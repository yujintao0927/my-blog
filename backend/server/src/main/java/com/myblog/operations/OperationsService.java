package com.myblog.operations;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.ApiException;
import com.myblog.core.Document;
import com.myblog.core.DocumentStore;
import com.myblog.core.Jsons;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.time.DayOfWeek;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class OperationsService {
    final DocumentStore store;
    final JdbcTemplate jdbc;
    final ObjectMapper mapper;
    final TransactionTemplate transactions;
    final Clock clock;
    final BackupArchive archive;
    final Path dataRoot;
    final Path backupRoot;
    private final Executor executor;

    public OperationsService(DocumentStore store, JdbcTemplate jdbc, ObjectMapper mapper,
            TransactionTemplate transactions, Clock clock, @Qualifier("operationsExecutor") Executor executor,
            @Value("${blog.data-dir}") String dataDirectory, @Value("${blog.backup-dir}") String backupDirectory) {
        this.store = store; this.jdbc = jdbc; this.mapper = mapper; this.transactions = transactions;
        this.clock = clock; this.executor = executor; this.archive = new BackupArchive(mapper);
        dataRoot = Path.of(dataDirectory).toAbsolutePath().normalize();
        backupRoot = Path.of(backupDirectory).toAbsolutePath().normalize();
        if (dataRoot.startsWith(backupRoot) || backupRoot.startsWith(dataRoot)) {
            throw new IllegalArgumentException("Runtime and backup directories must be separate");
        }
    }

    public Document backupNow(String reason) {
        String id = Jsons.id("b_");
        ObjectNode metadata = Jsons.object().put("status", "running").put("createdAt", now().toString())
                .put("reason", reason).put("retentionClass", "daily");
        metadata.putArray("scope").add("contents").add("siteSettings").add("uploads");
        store.create("backup", id, metadata);
        try {
            transactions.executeWithoutResult(status -> {
                exclusiveBarrier();
                Map<String, List<Document>> documents = businessSnapshot();
                try { archive.write(backupPath(id), documents, dataRoot.resolve("uploads")); }
                catch (IOException ex) { throw new UncheckedIOException(ex); }
            });
            Document current = store.find("backup", id).orElseThrow();
            ObjectNode complete = current.data().deepCopy().put("status", "succeeded").put("size", Files.size(backupPath(id)));
            return store.update("backup", id, current.revision(), complete);
        } catch (RuntimeException | IOException ex) {
            Document current = store.find("backup", id).orElseThrow();
            return store.update("backup", id, current.revision(), current.data().deepCopy()
                    .put("status", "failed").put("lastError", "BACKUP_STORAGE_FAILED"));
        }
    }

    Map<String, List<Document>> businessSnapshot() {
        Map<String, List<Document>> result = new LinkedHashMap<>();
        BackupArchive.BUSINESS_KINDS.stream().sorted().forEach(kind -> {
            List<Document> documents = store.list(kind);
            if (!documents.isEmpty()) { result.put(kind, documents); }
        });
        return result;
    }

    String dataRevision() {
        // Exclude audit so a safe audit entry does not invalidate its own restore confirmation.
        StringBuilder material = new StringBuilder();
        businessSnapshot().forEach((kind, documents) -> {
            if (!kind.equals("audit")) { documents.forEach(document -> material.append(kind).append(':').append(document.id())
                    .append(':').append(document.version()).append(':').append(document.data()).append('\n')); }
        });
        return "db_r" + BackupArchive.hash(material.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    void exclusiveBarrier() {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) { throw new IllegalStateException("Restore barrier requires a transaction"); }
        jdbc.queryForObject("SELECT id FROM blog_write_barrier WHERE id='main' FOR UPDATE", String.class);
    }

    Path backupPath(String id) {
        if (!id.matches("b_[a-f0-9]{32}")) { throw new ApiException(404, "NOT_FOUND", "Backup not found"); }
        return backupRoot.resolve(id + ".zip");
    }

    BackupArchive.Snapshot verifiedBackup(String id) {
        Document backup = store.find("backup", id).orElseThrow(() -> new ApiException(404, "NOT_FOUND", "Backup not found"));
        if (!backup.data().path("status").asText().equals("succeeded")) { throw new ApiException(422, "VALIDATION_FAILED", "Backup is not complete"); }
        try { return archive.read(backupPath(id)); }
        catch (IOException ex) { throw new ApiException(422, "VALIDATION_FAILED", "Backup integrity validation failed"); }
    }

    Document newOperation(String kind) {
        return store.create("operation", Jsons.id("op_"), Jsons.object().put("kind", kind).put("status", "pending")
                .put("createdAt", now().toString()).put("expiresAt", now().plusSeconds(86400).toString()));
    }

    public Document operation(String id) {
        return store.find("operation", id).orElseThrow(() -> new ApiException(404, "NOT_FOUND", "Operation not found"));
    }

    void operationState(String id, String state, String error) {
        transactions.executeWithoutResult(status -> {
            Document current = store.lock("operation", id);
            ObjectNode data = current.data().deepCopy().put("status", state);
            if (error != null) { data.put("lastError", error); } else { data.remove("lastError"); }
            store.update("operation", id, current.revision(), data);
        });
    }

    void submitAfterCommit(String operationId, Runnable task) {
        Runnable submit = () -> {
            try { executor.execute(task); }
            catch (RuntimeException ex) { operationState(operationId, "failed", "OPERATION_QUEUE_UNAVAILABLE"); }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { submit.run(); }
            });
        } else { submit.run(); }
    }

    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    @org.springframework.core.annotation.Order(20)
    public void markInterruptedOperations() {
        for (Document operation : store.list("operation")) {
            if (java.util.Set.of("pending", "running").contains(operation.data().path("status").asText())) {
                operationState(operation.id(), "failed", "PROCESS_RESTARTED");
            }
        }
    }

    public void retainBackups() {
        LocalDate today = now().atZone(ZoneId.of("Asia/Shanghai")).toLocalDate();
        LocalDate oldestDay = today.minusDays(6);
        LocalDate oldestWeek = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(3);
        Map<LocalDate, Document> weekly = new LinkedHashMap<>();
        List<Document> backups = store.list("backup").stream()
                .filter(doc -> doc.data().path("status").asText().equals("succeeded"))
                .sorted(Comparator.comparing(doc -> doc.data().path("createdAt").asText())).toList();
        String newestSuccessfulId = backups.isEmpty() ? null : backups.getLast().id();
        backups.forEach(doc -> {
            LocalDate week = Instant.parse(doc.data().path("createdAt").asText()).atZone(ZoneId.of("Asia/Shanghai"))
                    .toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            weekly.putIfAbsent(week, doc);
        });
        for (Document backup : backups) {
            LocalDate date = Instant.parse(backup.data().path("createdAt").asText()).atZone(ZoneId.of("Asia/Shanghai")).toLocalDate();
            LocalDate week = date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            boolean daily = !date.isBefore(oldestDay);
            boolean weeklyRepresentative = !week.isBefore(oldestWeek) && weekly.get(week).id().equals(backup.id());
            if (daily || weeklyRepresentative) {
                String retentionClass = daily && weeklyRepresentative ? "daily+weekly" : daily ? "daily" : "weekly";
                if (!retentionClass.equals(backup.data().path("retentionClass").asText())) {
                    store.update("backup", backup.id(), backup.revision(), backup.data().deepCopy().put("retentionClass", retentionClass));
                }
                continue;
            }
            // A prolonged outage must not age the final successful recovery point out of existence.
            if (backup.id().equals(newestSuccessfulId)) { continue; }
            try {
                Files.deleteIfExists(backupPath(backup.id()));
                store.delete("backup", backup.id(), backup.revision());
            } catch (IOException ex) {
                store.update("backup", backup.id(), backup.revision(), backup.data().deepCopy().put("lastError", "BACKUP_RETENTION_FAILED"));
            }
        }
    }

    Instant now() { return clock.instant(); }
}
