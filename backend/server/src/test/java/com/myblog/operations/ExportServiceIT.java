package com.myblog.operations;

import com.myblog.core.DocumentStore;
import com.myblog.core.Jsons;
import com.myblog.core.MySqlIntegrationSupport;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.zip.ZipFile;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.assertj.core.api.Assertions.*;

class ExportServiceIT extends MySqlIntegrationSupport {
    static final Path ROOT;
    static {
        try { ROOT = OperationsTestPaths.create("export"); }
        catch (java.io.IOException ex) { throw new ExceptionInInitializerError(ex); }
    }
    @DynamicPropertySource static void files(DynamicPropertyRegistry registry) {
        registry.add("blog.data-dir", () -> ROOT.resolve("runtime").toString());
        registry.add("blog.backup-dir", () -> ROOT.resolve("backups").toString());
        registry.add("blog.jobs.enabled", () -> "false");
    }
    @Autowired ExportService exports;
    @Autowired OperationsService operations;
    @Autowired DocumentStore store;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach void isolate() { jdbc.update("DELETE FROM blog_documents"); }

    @Test void exportsCurrentMarkdownAndOriginalMediaWithMetadataButNoCredentialFields() throws Exception {
        var working = Jsons.object().put("bodyMarkdown", "# Working copy\n![](media:m_export)");
        var content = Jsons.object().put("type", "note").put("status", "draft").put("accessMode", "password").put("passwordHash", "SECRET_HASH_CANARY");
        content.set("workingCopy", working);
        content.set("liveVersion", Jsons.object().put("bodyMarkdown", "OLD_LIVE_CANARY"));
        store.create("content", "c_export", content);
        store.create("media", "m_export", Jsons.object().put("status", "ready").put("mime", "application/pdf").put("name", "safe.pdf"));
        Path original = ROOT.resolve("runtime/uploads/m_export/original");
        Files.createDirectories(original.getParent());
        byte[] bytes = new byte[]{8, 6, 4, 2}; Files.write(original, bytes);
        var request = Jsons.object().put("includeMedia", true);
        request.putArray("contentIds").add("c_export");
        String id = exports.start(request).path("operationId").asText();
        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(15))
                .until(() -> java.util.Set.of("succeeded", "failed").contains(operations.operation(id).data().path("status").asText()));
        assertThat(operations.operation(id).data().path("status").asText()).isEqualTo("succeeded");
        try (var zip = new ZipFile(exports.download(id).toFile())) {
            String markdown = new String(zip.getInputStream(zip.getEntry("contents/c_export.md")).readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            String metadata = new String(zip.getInputStream(zip.getEntry("contents/c_export.json")).readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            assertThat(markdown).contains("# Working copy", "../media/m_export/original").doesNotContain("OLD_LIVE_CANARY", "SECRET_HASH_CANARY");
            assertThat(metadata).contains("draft", "note").doesNotContain("SECRET_HASH_CANARY", "passwordHash", "liveVersion");
            assertThat(zip.getInputStream(zip.getEntry("media/m_export/original")).readAllBytes()).containsExactly(bytes);
        }
    }

    @Test void emptyOrUnknownScopeIsRejectedInsteadOfExportingEverything() {
        assertThatThrownBy(() -> exports.start(Jsons.object())).isInstanceOf(com.myblog.core.ApiException.class);
        var unknown = Jsons.object(); unknown.putArray("contentIds").add("c_does_not_exist");
        assertThatThrownBy(() -> exports.start(unknown)).isInstanceOf(com.myblog.core.ApiException.class);
        assertThat(store.list("operation")).isEmpty();
    }
}
