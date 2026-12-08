package com.myblog.operations;

import com.myblog.core.DocumentStore;
import com.myblog.core.Jsons;
import com.myblog.core.MySqlIntegrationSupport;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import com.myblog.security.Passwords;
import com.myblog.security.AuthService;
import com.myblog.core.AuditSink;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.beans.factory.annotation.Qualifier;
import java.util.concurrent.Executor;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.assertj.core.api.Assertions.*;

/** Real MySQL + real filesystem service integration, separate from HTTP authorization tests. */
class OperationsRestoreIT extends MySqlIntegrationSupport {
    static final Path ROOT;
    static {
        try { ROOT = OperationsTestPaths.create("restore"); }
        catch (java.io.IOException ex) { throw new ExceptionInInitializerError(ex); }
    }
    @DynamicPropertySource static void files(DynamicPropertyRegistry registry) {
        registry.add("blog.data-dir", () -> ROOT.resolve("runtime").toString());
        registry.add("blog.backup-dir", () -> ROOT.resolve("backups").toString());
        registry.add("blog.jobs.enabled", () -> "false");
    }
    @Autowired OperationsService operations;
    @Autowired DocumentStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired RestoreService restores;
    @Autowired Passwords passwords;
    @Autowired ObjectProvider<AuthService> authentication;
    @Autowired ObjectProvider<AuditSink> audits;
    @Autowired TransactionTemplate transactions;
    @Autowired java.time.Clock clock;
    @Autowired RestoreGate gate;
    @Autowired @Qualifier("operationsExecutor") Executor executor;

    @BeforeEach void isolate() throws Exception {
        jdbc.update("DELETE FROM blog_documents");
        Files.createDirectories(ROOT.resolve("runtime/uploads/m_it"));
        Files.write(ROOT.resolve("runtime/uploads/m_it/original"), new byte[]{1, 2, 3});
    }

    @Test void backupPersistsVerifiableBusinessDataAndFilesWithoutAdminSession() throws Exception {
        store.create("content", "c_backup", Jsons.object().put("type", "note").put("passwordHash", "content-hash"));
        store.create("admin-session", "secret-session", Jsons.object().put("token", "SESSION_CANARY"));
        var backup = operations.backupNow("manual-test");
        assertThat(backup.data().path("status").asText()).isEqualTo("succeeded");
        Path archive = ROOT.resolve("backups").resolve(backup.id() + ".zip");
        var snapshot = new BackupArchive(new com.fasterxml.jackson.databind.ObjectMapper()).read(archive);
        assertThat(snapshot.documents()).containsKey("content").doesNotContainKeys("admin", "admin-session", "content-unlock");
        assertThat(snapshot.files().get("m_it/original")).containsExactly(1, 2, 3);
        assertThat(snapshot.documents().get("content").getFirst().data().path("passwordHash").asText()).isEqualTo("content-hash");
    }

    @Test void failedArchiveWriteDoesNotChangeStoredContent() throws Exception {
        var original = store.create("content", "c_preserved", Jsons.object().put("bodyMarkdown", "KEEP_ME"));
        // Deterministic filesystem failure: the configured directory is replaced with a regular file.
        Path blockedRoot = ROOT.resolve("not-a-directory");
        Files.writeString(blockedRoot, "blocked");
        var archive = new BackupArchive(new com.fasterxml.jackson.databind.ObjectMapper());
        assertThatThrownBy(() -> archive.write(blockedRoot.resolve("backup.zip"), java.util.Map.of("content", java.util.List.of(original)), ROOT.resolve("runtime/uploads")))
                .isInstanceOf(java.io.IOException.class);
        assertThat(store.find("content", "c_preserved").orElseThrow()).isEqualTo(original);
    }

    @Test void actualIsolatedRestorePreservesCurrentAdminRestoresPasswordAndRevokesCredentialRecords() throws Exception {
        String currentAdminHash = passwords.hash("Current-admin-test-123");
        store.create("admin", "main", Jsons.object().put("username", "local-admin").put("generation", 1).put("passwordHash", currentAdminHash));
        var original = store.create("content", "c_restore", Jsons.object().put("type", "note").put("status", "published")
                .put("accessMode", "password").put("passwordGeneration", 1).put("passwordHash", passwords.hash("Old-content-pass-123"))
                .set("workingCopy", Jsons.object().put("bodyMarkdown", "OLD_BODY")));
        var backup = operations.backupNow("before-change");
        assertThat(backup.data().path("status").asText()).isEqualTo("succeeded");
        var changedData = original.data().deepCopy();
        ((com.fasterxml.jackson.databind.node.ObjectNode) changedData.path("workingCopy")).put("bodyMarkdown", "NEW_BODY");
        var changed = store.update("content", original.id(), original.revision(), changedData);
        Files.write(ROOT.resolve("runtime/uploads/m_it/original"), new byte[]{7, 8, 9});
        store.create("admin-session", "old_admin_session", Jsons.object().put("generation", 1));
        store.create("content-unlock", "old_unlock", Jsons.object().put("contentId", original.id()));
        var confirmation = restores.check(backup.id(), "Current-admin-test-123", "local-admin");
        var accepted = restores.accept(backup.id(), confirmation.path("confirmationToken").asText(), true,
                confirmation.path("currentDataRevision").asText(), "local-admin");
        String id = accepted.path("operationId").asText();
        org.awaitility.Awaitility.await().atMost(java.time.Duration.ofSeconds(20))
                .until(() -> java.util.Set.of("succeeded", "failed").contains(operations.operation(id).data().path("status").asText()));
        assertThat(operations.operation(id).data().path("status").asText()).isEqualTo("succeeded");
        var restored = store.find("content", original.id()).orElseThrow();
        assertThat(restored.version()).isGreaterThan(changed.version());
        assertThat(restored.data().path("workingCopy").path("bodyMarkdown").asText()).isEqualTo("OLD_BODY");
        assertThat(passwords.matches("Old-content-pass-123", restored.data().path("passwordHash").asText())).isTrue();
        assertThat(store.find("admin", "main").orElseThrow().data().path("passwordHash").asText()).isEqualTo(currentAdminHash);
        assertThat(store.list("admin-session")).isEmpty();
        assertThat(store.list("content-unlock")).isEmpty();
        assertThat(Files.readAllBytes(ROOT.resolve("runtime/uploads/m_it/original"))).containsExactly(1, 2, 3);
        assertThatThrownBy(() -> restores.accept(backup.id(), confirmation.path("confirmationToken").asText(), true,
                confirmation.path("currentDataRevision").asText(), "local-admin")).isInstanceOf(com.myblog.core.ApiException.class);
    }

    @Test void actualRestoreRoundTripsEveryWhitelistedKindAndExcludesCredentials() throws Exception {
        store.create("admin", "main", Jsons.object().put("username", "local-admin").put("generation", 1)
                .put("passwordHash", passwords.hash("Current-admin-test-123")));
        java.util.Set<String> expectedKinds = java.util.Set.of("content", "media", "profile", "site", "category", "tag",
                "series", "curation", "audit", "content-version", "content-link", "collection");
        java.util.Map<String, com.myblog.core.Document> originals = new java.util.HashMap<>();
        for (String kind : expectedKinds) {
            originals.put(kind, store.create(kind, "fixture_" + kind,
                    Jsons.object().put("roundTripCanary", kind).put("nullable", (String) null)
                            .set("items", Jsons.object().putArray("list").add("中文").add(42))));
        }
        for (String kind : new String[]{"admin-session", "content-unlock", "content-read", "admin-login-limit", "content-unlock-attempt", "restore-confirmation"}) {
            store.create(kind, "excluded_" + kind, Jsons.object().put("secret", "EXCLUDED_CREDENTIAL_CANARY"));
        }
        var backup = operations.backupNow("all-kinds-fixture");
        assertThat(backup.data().path("status").asText()).isEqualTo("succeeded");
        var snapshot = new BackupArchive(new com.fasterxml.jackson.databind.ObjectMapper())
                .read(ROOT.resolve("backups").resolve(backup.id() + ".zip"));
        assertThat(snapshot.documents().keySet()).containsExactlyInAnyOrderElementsOf(expectedKinds);
        assertThat(snapshot.documents().toString()).doesNotContain("EXCLUDED_CREDENTIAL_CANARY");
        for (var entry : originals.entrySet()) {
            var original = entry.getValue();
            store.update(entry.getKey(), original.id(), original.revision(), Jsons.object().put("roundTripCanary", "changed"));
            store.create(entry.getKey(), "post_backup_" + entry.getKey(), Jsons.object().put("afterBackup", true));
        }
        var checked = restores.check(backup.id(), "Current-admin-test-123", "local-admin");
        var accepted = restores.accept(backup.id(), checked.path("confirmationToken").asText(), true,
                checked.path("currentDataRevision").asText(), "local-admin");
        String operationId = accepted.path("operationId").asText();
        org.awaitility.Awaitility.await().atMost(java.time.Duration.ofSeconds(20))
                .until(() -> java.util.Set.of("succeeded", "failed").contains(operations.operation(operationId).data().path("status").asText()));
        assertThat(operations.operation(operationId).data().path("status").asText()).isEqualTo("succeeded");
        for (var entry : originals.entrySet()) {
            var restored = store.find(entry.getKey(), entry.getValue().id()).orElseThrow();
            assertThat(restored.data()).as(entry.getKey()).isEqualTo(entry.getValue().data());
            assertThat(restored.version()).as(entry.getKey()).isGreaterThan(entry.getValue().version() + 1);
            assertThat(store.find(entry.getKey(), "post_backup_" + entry.getKey())).isEmpty();
        }
        assertThat(store.list("admin-session")).isEmpty();
        assertThat(store.list("content-unlock")).isEmpty();
        assertThat(store.list("restore-confirmation")).isEmpty();
        assertThat(store.find("admin", "main").orElseThrow().data().path("username").asText()).isEqualTo("local-admin");
    }

    @Test void failedPreRestoreBackupLeavesCurrentBusinessDataAndFilesUnchanged() throws Exception {
        store.create("admin", "main", Jsons.object().put("username", "local-admin").put("generation", 1)
                .put("passwordHash", passwords.hash("Current-admin-test-123")));
        var original = store.create("content", "c_no_overwrite", Jsons.object().put("bodyMarkdown", "BACKUP_OLD"));
        var backup = operations.backupNow("before-change");
        var current = store.update("content", original.id(), original.revision(), Jsons.object().put("bodyMarkdown", "CURRENT_UNCHANGED"));
        byte[] beforeFile = Files.readAllBytes(ROOT.resolve("runtime/uploads/m_it/original"));
        OperationsService unavailableBackup = new OperationsService(store, jdbc, new com.fasterxml.jackson.databind.ObjectMapper(),
                transactions, clock, executor, ROOT.resolve("runtime").toString(), ROOT.resolve("backups").toString()) {
            @Override public com.myblog.core.Document backupNow(String reason) {
                if (reason.equals("pre_restore")) {
                    return new com.myblog.core.Document("injected-failure", 1, Jsons.object().put("status", "failed").put("lastError", "BACKUP_STORAGE_FAILED"));
                }
                return super.backupNow(reason);
            }
        };
        RestoreService restore = new RestoreService(unavailableBackup, passwords, authentication, audits, gate);
        var checked = restore.check(backup.id(), "Current-admin-test-123", "local-admin");
        var accepted = restore.accept(backup.id(), checked.path("confirmationToken").asText(), true,
                checked.path("currentDataRevision").asText(), "local-admin");
        String id = accepted.path("operationId").asText();
        org.awaitility.Awaitility.await().atMost(java.time.Duration.ofSeconds(20))
                .until(() -> operations.operation(id).data().path("status").asText().equals("failed"));
        assertThat(store.find("content", original.id()).orElseThrow()).isEqualTo(current);
        assertThat(Files.readAllBytes(ROOT.resolve("runtime/uploads/m_it/original"))).containsExactly(beforeFile);
    }
}
