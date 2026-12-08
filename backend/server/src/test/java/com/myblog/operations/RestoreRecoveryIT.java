package com.myblog.operations;

import com.myblog.core.MySqlIntegrationSupport;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.assertj.core.api.Assertions.*;

/** Deterministic crash-state reconstruction; not a claim of killing a live restore process. */
class RestoreRecoveryIT extends MySqlIntegrationSupport {
    static final Path ROOT;
    static {
        try { ROOT = OperationsTestPaths.create("recovery"); }
        catch (java.io.IOException ex) { throw new ExceptionInInitializerError(ex); }
    }
    @DynamicPropertySource static void files(DynamicPropertyRegistry registry) {
        registry.add("blog.data-dir", () -> ROOT.resolve("runtime").toString());
        registry.add("blog.backup-dir", () -> ROOT.resolve("backups").toString());
        registry.add("blog.jobs.enabled", () -> "false");
    }
    @Autowired OperationsService operations;
    @Autowired JdbcTemplate jdbc;
    @BeforeEach void setup() throws Exception {
        jdbc.update("DELETE FROM blog_documents");
        Files.createDirectories(ROOT.resolve("runtime/uploads/m_recovery"));
        Files.writeString(ROOT.resolve("runtime/uploads/m_recovery/original"), "OLD_FILES");
    }

    @Test void uncommittedRestoreRecoversPreviousFilesBeforeServingAgain() throws Exception {
        var operation = operations.newOperation("restore");
        operations.operationState(operation.id(), "running", null);
        var recovery = new RestoreRecovery(operations);
        recovery.begin(operation.id(), true);
        Files.move(ROOT.resolve("runtime/uploads"), recovery.previous(operation.id()));
        Files.createDirectories(ROOT.resolve("runtime/uploads/m_recovery"));
        Files.writeString(ROOT.resolve("runtime/uploads/m_recovery/original"), "NEW_UNCOMMITTED_FILES");
        recovery.recoverInterrupted();
        assertThat(Files.readString(ROOT.resolve("runtime/uploads/m_recovery/original"))).isEqualTo("OLD_FILES");
        assertThat(operations.operation(operation.id()).data().path("status").asText()).isEqualTo("failed");
        assertThat(operations.operation(operation.id()).data().path("lastError").asText()).isEqualTo("RESTORE_INTERRUPTED");
        assertThat(recovery.previous(operation.id())).doesNotExist();
    }

    @Test void committedRestoreKeepsNewFilesAndOnlyCleansPreviousFiles() throws Exception {
        var operation = operations.newOperation("restore");
        var recovery = new RestoreRecovery(operations);
        recovery.begin(operation.id(), true);
        Files.move(ROOT.resolve("runtime/uploads"), recovery.previous(operation.id()));
        Files.createDirectories(ROOT.resolve("runtime/uploads/m_recovery"));
        Files.writeString(ROOT.resolve("runtime/uploads/m_recovery/original"), "COMMITTED_NEW_FILES");
        operations.operationState(operation.id(), "succeeded", null);
        recovery.recoverInterrupted();
        assertThat(Files.readString(ROOT.resolve("runtime/uploads/m_recovery/original"))).isEqualTo("COMMITTED_NEW_FILES");
        assertThat(operations.operation(operation.id()).data().path("status").asText()).isEqualTo("succeeded");
        assertThat(recovery.previous(operation.id())).doesNotExist();
    }
}
