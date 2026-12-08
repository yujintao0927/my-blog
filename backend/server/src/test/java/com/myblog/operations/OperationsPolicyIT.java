package com.myblog.operations;

import com.myblog.core.DocumentStore;
import com.myblog.core.Jsons;
import com.myblog.core.MySqlIntegrationSupport;
import com.myblog.core.AuditSink;
import com.myblog.security.AuthService;
import com.myblog.security.Passwords;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

class OperationsPolicyIT extends MySqlIntegrationSupport {
    static final Instant NOW = Instant.parse("2026-12-08T04:00:00Z");
    static final Path ROOT;
    static { try { ROOT = OperationsTestPaths.create("policy"); } catch (java.io.IOException ex) { throw new ExceptionInInitializerError(ex); } }
    @DynamicPropertySource static void files(DynamicPropertyRegistry registry) {
        registry.add("blog.data-dir", () -> ROOT.resolve("runtime").toString());
        registry.add("blog.backup-dir", () -> ROOT.resolve("backups").toString());
        registry.add("blog.jobs.enabled", () -> "false");
    }
    @Autowired DocumentStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired com.fasterxml.jackson.databind.ObjectMapper mapper;
    @Autowired TransactionTemplate transactions;
    @Autowired @Qualifier("operationsExecutor") Executor executor;
    @Autowired Passwords passwords;
    @Autowired ObjectProvider<AuthService> authentication;
    @Autowired ObjectProvider<AuditSink> audits;
    @Autowired RestoreGate gate;
    @BeforeEach void clear() throws Exception { jdbc.update("DELETE FROM blog_documents"); Files.createDirectories(ROOT.resolve("backups")); }

    @Test void retainsSevenDailyDatesAndFourWeeklyRepresentativesWithAccurateClasses() throws Exception {
        Map<LocalDate, String> ids = new java.util.HashMap<>();
        for (int age = 0; age <= 40; age++) {
            LocalDate date = LocalDate.parse("2026-12-08").minusDays(age);
            String id = Jsons.id("b_"); ids.put(date, id);
            store.create("backup", id, Jsons.object().put("status", "succeeded").put("createdAt", date.atTime(4, 0).toInstant(ZoneOffset.UTC).toString()).put("retentionClass", "daily"));
            Files.writeString(ROOT.resolve("backups").resolve(id + ".zip"), "retention fixture, not an archive integrity test");
        }
        OperationsService fixed = fixed(NOW); fixed.retainBackups();
        Set<LocalDate> expected = new java.util.HashSet<>();
        for (int age = 0; age < 7; age++) { expected.add(LocalDate.parse("2026-12-08").minusDays(age)); }
        expected.addAll(Set.of(LocalDate.parse("2026-11-16"), LocalDate.parse("2026-11-23"), LocalDate.parse("2026-11-30")));
        assertThat(store.list("backup").stream().map(doc -> Instant.parse(doc.data().path("createdAt").asText()).atZone(ZoneOffset.UTC).toLocalDate()).toList())
                .containsExactlyInAnyOrderElementsOf(expected);
        assertThat(store.find("backup", ids.get(LocalDate.parse("2026-11-16"))).orElseThrow().data().path("retentionClass").asText()).isEqualTo("weekly");
        assertThat(store.find("backup", ids.get(LocalDate.parse("2026-12-07"))).orElseThrow().data().path("retentionClass").asText()).isEqualTo("daily+weekly");
        for (var entry : ids.entrySet()) { assertThat(Files.exists(ROOT.resolve("backups").resolve(entry.getValue() + ".zip"))).isEqualTo(expected.contains(entry.getKey())); }
    }

    @Test void retentionKeepsNewestRecoverableArchiveAfterLongBackupOutage() throws Exception {
        var oldest = fixed(NOW.minusSeconds(70L * 86400)).backupNow("outage-fixture");
        var newest = fixed(NOW.minusSeconds(60L * 86400)).backupNow("outage-fixture");
        store.create("backup", "b_recent_failed", Jsons.object().put("status", "failed").put("createdAt", NOW.toString()));

        fixed(NOW).retainBackups();

        assertThat(store.find("backup", oldest.id())).isEmpty();
        assertThat(store.find("backup", newest.id())).isPresent();
        assertThat(store.find("backup", "b_recent_failed")).isPresent();
        assertThat(ROOT.resolve("backups").resolve(oldest.id() + ".zip")).doesNotExist();
        Path retained = ROOT.resolve("backups").resolve(newest.id() + ".zip");
        assertThat(retained).exists();
        assertThat(new BackupArchive(mapper).read(retained).documents()).isNotNull();
    }

    @Test void confirmationExpiresExactlyAtFiveMinutesAndCreatesNoRestoreOperation() {
        store.create("admin", "main", Jsons.object().put("username", "policy-admin").put("passwordHash", passwords.hash("Policy-admin-pass-123")).put("generation", "g1"));
        var fixed = fixed(NOW);
        var backup = fixed.backupNow("expiry-test");
        var checker = new RestoreService(fixed, passwords, authentication, audits, gate);
        var checked = checker.check(backup.id(), "Policy-admin-pass-123", "policy-admin");
        var expired = new RestoreService(fixed(NOW.plusSeconds(300)), passwords, authentication, audits, gate);
        assertThatThrownBy(() -> expired.accept(backup.id(), checked.path("confirmationToken").asText(), true,
                checked.path("currentDataRevision").asText(), "policy-admin"))
                .isInstanceOf(com.myblog.core.ApiException.class).extracting("code").isEqualTo("VALIDATION_FAILED");
        assertThat(store.list("operation")).isEmpty();
    }

    @Test void expiredExportsAreNotDownloadableAndTheirFileIsRemoved() throws Exception {
        String id = Jsons.id("op_");
        store.create("operation", id, Jsons.object().put("kind", "export").put("status", "succeeded").put("expiresAt", NOW.toString()));
        Path file = ROOT.resolve("runtime/exports").resolve(id + ".zip");
        Files.createDirectories(file.getParent()); Files.write(file, new byte[]{1});
        var exports = new ExportService(fixed(NOW));
        assertThatThrownBy(() -> exports.download(id)).isInstanceOf(com.myblog.core.ApiException.class).extracting("status").isEqualTo(404);
        exports.cleanupExpired(); assertThat(file).doesNotExist();
    }

    private OperationsService fixed(Instant now) {
        return new OperationsService(store, jdbc, mapper, transactions, Clock.fixed(now, ZoneOffset.UTC), executor,
                ROOT.resolve("runtime").toString(), ROOT.resolve("backups").toString());
    }
}
