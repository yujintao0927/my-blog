package com.myblog.operations;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.ApiException;
import com.myblog.core.AuditSink;
import com.myblog.core.Document;
import com.myblog.core.Jsons;
import com.myblog.security.AuthService;
import com.myblog.security.Passwords;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

@Service
public class RestoreService {
    private final OperationsService operations;
    private final Passwords passwords;
    private final ObjectProvider<AuthService> authentication;
    private final ObjectProvider<AuditSink> audits;
    private final RestoreRecovery recovery;
    private final RestoreGate gate;
    private final SecureRandom random = new SecureRandom();

    public RestoreService(OperationsService operations, Passwords passwords, ObjectProvider<AuthService> authentication,
            ObjectProvider<AuditSink> audits, RestoreGate gate) {
        this.operations = operations; this.passwords = passwords; this.authentication = authentication; this.audits = audits;
        this.recovery = new RestoreRecovery(operations);
        this.gate = gate;
    }

    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    @org.springframework.core.annotation.Order(10)
    public void recoverInterruptedRestores() throws IOException { recovery.recoverInterrupted(); gate.recovered(); }

    public ObjectNode check(String backupId, String currentPassword, String actor) {
        Document admin = operations.store.find("admin", "main").orElseThrow(() -> new ApiException(401, "ADMIN_REQUIRED", "Initialize the current administrator first"));
        if (currentPassword == null || !passwords.matches(currentPassword, admin.data().path("passwordHash").asText())) {
            throw new ApiException(403, "REAUTH_FAILED", "Current administrator password is incorrect");
        }
        validateMedia(operations.verifiedBackup(backupId));
        byte[] entropy = new byte[32]; random.nextBytes(entropy);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
        String tokenId = tokenId(token);
        Instant expires = operations.now().plusSeconds(300);
        return operations.transactions.execute(status -> {
            String revision = operations.dataRevision();
            operations.store.create("restore-confirmation", tokenId, Jsons.object().put("backupId", backupId)
                    .put("actor", actor).put("dataRevision", revision).put("expiresAt", expires.toString()));
            ObjectNode result = Jsons.object().put("backupId", backupId).put("confirmationToken", token)
                    .put("expiresAt", expires.toString()).put("currentDataRevision", revision);
            result.putArray("scope").add("contents").add("siteSettings").add("uploads");
            result.putArray("warnings").add("当前内容、设置和上传文件将被覆盖；执行前会备份当前数据。")
                    .add("保留当前管理员账号；所有旧登录和单篇解锁凭证失效。")
                    .add("备份中的旧内容密码摘要会恢复生效，需重新输入对应密码解锁。");
            return result;
        });
    }

    public ObjectNode accept(String backupId, String token, boolean confirmed, String expectedRevision, String actor) {
        if (expectedRevision == null || expectedRevision.isBlank()) { throw new ApiException(428, "REVISION_REQUIRED", "Current data revision is required"); }
        if (!expectedRevision.matches("db_r[a-f0-9]{64}")) { throw new ApiException(400, "INVALID_REQUEST", "Invalid current data revision"); }
        if (!confirmed || token == null || token.isBlank()) { throw new ApiException(422, "VALIDATION_FAILED", "Explicit overwrite confirmation is required"); }
        return operations.transactions.execute(status -> {
            Document confirmation = operations.store.find("restore-confirmation", tokenId(token))
                    .orElseThrow(() -> new ApiException(422, "VALIDATION_FAILED", "Confirmation is invalid or already used"));
            confirmation = operations.store.lock("restore-confirmation", confirmation.id());
            ObjectNode data = confirmation.data();
            if (!data.path("backupId").asText().equals(backupId) || !data.path("actor").asText().equals(actor)
                    || !operations.now().isBefore(Instant.parse(data.path("expiresAt").asText()))) {
                throw new ApiException(422, "VALIDATION_FAILED", "Confirmation does not match or has expired");
            }
            if (!data.path("dataRevision").asText().equals(expectedRevision) || !operations.dataRevision().equals(expectedRevision)) {
                throw new ApiException(409, "VERSION_CONFLICT", "Business data changed; check the restore again");
            }
            validateMedia(operations.verifiedBackup(backupId));
            operations.store.delete("restore-confirmation", confirmation.id(), confirmation.revision());
            Document operation = operations.newOperation("restore");
            operations.submitAfterCommit(operation.id(), () -> run(operation.id(), backupId, expectedRevision));
            ObjectNode result = Jsons.object().put("operationId", operation.id()).put("status", "pending");
            result.putArray("scope").add("contents").add("siteSettings").add("uploads");
            return result;
        });
    }

    private void run(String operationId, String backupId, String expectedRevision) {
        Path stage = recovery.stage(operationId);
        Path old = recovery.previous(operationId);
        Path uploads = operations.dataRoot.resolve("uploads");
        AtomicBoolean movedOld = new AtomicBoolean();
        AtomicBoolean movedNew = new AtomicBoolean();
        AtomicBoolean committed = new AtomicBoolean();
        boolean gateHeld = false;
        try {
            AuthService auth = authentication.getIfAvailable();
            AuditSink audit = audits.getIfAvailable();
            if (auth == null || audit == null) { throw new ApiException(503, "TEMPORARILY_UNAVAILABLE", "Security services are unavailable"); }
            gate.enterRestore(); gateHeld = true;
            operations.operationState(operationId, "running", null);
            BackupArchive.Snapshot snapshot = operations.verifiedBackup(backupId);
            validateMedia(snapshot);
            Files.createDirectories(operations.dataRoot);
            Files.createDirectory(stage);
            for (var file : snapshot.files().entrySet()) {
                Path target = stage.resolve(BackupArchive.safeRelativeName(file.getKey())).normalize();
                if (!target.startsWith(stage)) { throw new IOException("Unsafe restore target"); }
                Files.createDirectories(target.getParent());
                Files.write(target, file.getValue());
            }
            Document before = operations.backupNow("pre_restore");
            if (!before.data().path("status").asText().equals("succeeded")) { throw new IOException("Pre-restore backup failed"); }
            operations.transactions.executeWithoutResult(status -> {
                operations.exclusiveBarrier();
                if (!operations.dataRevision().equals(expectedRevision)) { throw new ApiException(409, "VERSION_CONFLICT", "Business data changed before restore execution"); }
                Map<String, Long> previousVersions = new HashMap<>();
                operations.businessSnapshot().forEach((kind, documents) -> documents.forEach(document -> previousVersions.put(kind + "/" + document.id(), document.version())));
                try {
                    recovery.begin(operationId, Files.exists(uploads));
                    if (Files.exists(uploads)) { Files.move(uploads, old, StandardCopyOption.ATOMIC_MOVE); movedOld.set(true); }
                    Files.move(stage, uploads, StandardCopyOption.ATOMIC_MOVE); movedNew.set(true);
                } catch (IOException ex) { throw new java.io.UncheckedIOException(ex); }
                for (String kind : BackupArchive.BUSINESS_KINDS) { operations.jdbc.update("DELETE FROM blog_documents WHERE kind=?", kind); }
                snapshot.documents().forEach((kind, documents) -> documents.forEach(document -> {
                    long version = Math.max(document.version(), previousVersions.getOrDefault(kind + "/" + document.id(), 0L)) + 1;
                    ObjectNode restoredData = document.data().deepCopy();
                    if (kind.equals("content") && restoredData.path("schedule").isObject()) {
                        String scheduleState = restoredData.path("schedule").path("status").asText();
                        if (java.util.Set.of("pending", "running", "needs_confirmation").contains(scheduleState)) {
                            ((ObjectNode) restoredData.path("schedule")).put("status", "needs_confirmation");
                        }
                    }
                    operations.jdbc.update("INSERT INTO blog_documents(kind,id,version,payload) VALUES(?,?,?,?)", kind, document.id(), version, restoredData.toString());
                }));
                for (String kind : new String[]{"content-unlock", "content-read", "content-unlock-attempt", "restore-confirmation"}) {
                    operations.jdbc.update("DELETE FROM blog_documents WHERE kind=?", kind);
                }
                auth.revokeAll();
                audit.record("restore", backupId, "succeeded", Jsons.object().put("operationId", operationId));
                operations.operationState(operationId, "succeeded", null);
            });
            committed.set(true);
            recovery.deleteTree(old);
            recovery.finish(operationId);
        } catch (Exception ex) {
            if (committed.get()) {
                // The restored data/files are already committed; a cleanup failure must not undo only the files.
                operations.operationState(operationId, "succeeded", "RESTORE_CLEANUP_REQUIRED");
                return;
            }
            if (ex instanceof org.springframework.transaction.TransactionSystemException) {
                // A commit acknowledgement may be ambiguous: retain both file sets and the journal.
                gate.requireRecovery();
                org.slf4j.LoggerFactory.getLogger(RestoreService.class).error("Restore commit outcome is unknown; local journal recovery required for {}", operationId);
                return;
            }
            boolean recoveryRequired = false;
            try {
                if (movedNew.get()) { recovery.deleteTree(uploads); }
                if (movedOld.get() && Files.exists(old)) { Files.move(old, uploads, StandardCopyOption.ATOMIC_MOVE); }
                recovery.finish(operationId);
            } catch (IOException rollbackFailure) { recoveryRequired = true; }
            if (recoveryRequired) { gate.requireRecovery(); }
            operations.operationState(operationId, "failed", recoveryRequired ? "RESTORE_RECOVERY_REQUIRED" : "RESTORE_FAILED");
        } finally {
            try { recovery.deleteTree(stage); }
            catch (IOException cleanupFailure) {
                org.slf4j.LoggerFactory.getLogger(RestoreService.class).warn("Non-public restore staging cleanup failed for operation {}", operationId);
            }
            if (gateHeld) { gate.leaveRestore(); }
        }
    }

    private void validateMedia(BackupArchive.Snapshot snapshot) {
        for (Document media : snapshot.documents().getOrDefault("media", java.util.List.of())) {
            if (!media.data().path("status").asText().equals("ready")) { continue; }
            if (!media.data().path("variants").isArray() || java.util.stream.StreamSupport.stream(media.data().path("variants").spliterator(), false)
                    .noneMatch(variant -> variant.path("name").asText().equals("original"))) {
                throw new ApiException(422, "VALIDATION_FAILED", "Backup ready media has no original variant");
            }
            for (var variant : media.data().path("variants")) {
                String name = variant.path("name").asText();
                if (!java.util.Set.of("original", "display", "thumbnail").contains(name) || !snapshot.files().containsKey(media.id() + "/" + name)) {
                    throw new ApiException(422, "VALIDATION_FAILED", "Backup is missing a declared media file");
                }
            }
        }
    }

    private static String tokenId(String token) { return BackupArchive.hash(token.getBytes(StandardCharsets.UTF_8)); }
}
