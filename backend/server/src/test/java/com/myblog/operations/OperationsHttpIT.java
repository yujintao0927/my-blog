package com.myblog.operations;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.DocumentStore;
import com.myblog.core.Jsons;
import com.myblog.core.MySqlIntegrationSupport;
import com.myblog.security.Passwords;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.assertj.core.api.Assertions.*;

/** Every request crosses TCP and the real session/CSRF filters; content records below are explicit fixtures. */
class OperationsHttpIT extends MySqlIntegrationSupport {
    static final Path ROOT;
    static { try { ROOT = OperationsTestPaths.create("http"); } catch (java.io.IOException ex) { throw new ExceptionInInitializerError(ex); } }
    @DynamicPropertySource static void files(DynamicPropertyRegistry registry) {
        registry.add("blog.data-dir", () -> ROOT.resolve("runtime").toString());
        registry.add("blog.backup-dir", () -> ROOT.resolve("backups").toString());
        registry.add("blog.jobs.enabled", () -> "false");
    }
    @LocalServerPort int port;
    @Autowired DocumentStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired Passwords passwords;
    @Autowired ObjectMapper mapper;
    @Autowired OperationsService operations;
    @BeforeEach void fixtures() {
        jdbc.update("DELETE FROM blog_documents"); jdbc.update("DELETE FROM blog_idempotency");
        store.create("admin", "main", Jsons.object().put("username", "test-operator").put("generation", "generation_test")
                .put("passwordHash", passwords.hash("Local-test-admin-123")));
        ObjectNode data = Jsons.object().put("type", "note").put("status", "draft");
        data.set("workingCopy", Jsons.object().put("bodyMarkdown", "Explicit test fixture"));
        store.create("content", "c_http_ops", data);
    }

    @Test void export202ReplaysOverRealHttpAndDownloadRemainsAuthenticated() throws Exception {
        HttpClient admin = browser(); String csrf = login(admin);
        ObjectNode body = Jsons.object().put("includeMedia", true); body.putArray("contentIds").add("c_http_ops");
        var first = send(admin, "POST", "/api/v1/admin/exports", body, csrf, Map.of("Idempotency-Key", "export-http-1"));
        assertThat(first.statusCode()).isEqualTo(202);
        String id = json(first).path("data").path("operationId").asText();
        var replay = send(admin, "POST", "/api/v1/admin/exports", body, csrf, Map.of("Idempotency-Key", "export-http-1"));
        assertThat(replay.statusCode()).isEqualTo(202);
        assertThat(json(replay).path("data").path("operationId").asText()).isEqualTo(id);
        ObjectNode changed = Jsons.object(); changed.putArray("types").add("note");
        assertThat(send(admin, "POST", "/api/v1/admin/exports", changed, csrf, Map.of("Idempotency-Key", "export-http-1")).statusCode()).isEqualTo(409);
        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(15)).until(() -> operations.operation(id).data().path("status").asText().equals("succeeded"));
        assertThat(send(admin, "GET", "/api/v1/admin/exports/" + id + "/download", null, null, Map.of()).statusCode()).isEqualTo(200);
        assertThat(send(browser(), "GET", "/api/v1/admin/exports/" + id + "/download", null, null, Map.of()).statusCode()).isEqualTo(401);
        assertThat(send(admin, "POST", "/api/v1/admin/exports", body, null, Map.of()).statusCode()).isEqualTo(403);
    }

    @Test void restoreRequiresPasswordConfirmationRevisionAndNewLoginAfterSuccess() throws Exception {
        HttpClient admin = browser(); String csrf = login(admin);
        var backup = operations.backupNow("http-fixture");
        assertThat(backup.data().path("status").asText()).isEqualTo("succeeded");
        String checkPath = "/api/v1/admin/backups/" + backup.id() + "/restore-check";
        assertThat(send(admin, "POST", checkPath, Jsons.object().put("currentPassword", "incorrect-password"), csrf, Map.of()).statusCode()).isEqualTo(403);
        var check = send(admin, "POST", checkPath, Jsons.object().put("currentPassword", "Local-test-admin-123"), csrf, Map.of());
        assertThat(check.statusCode()).isEqualTo(200);
        JsonNode checked = json(check).path("data");
        ObjectNode confirm = Jsons.object().put("confirmationToken", checked.path("confirmationToken").asText()).put("confirmOverwrite", true);
        String restorePath = "/api/v1/admin/backups/" + backup.id() + "/restore";
        assertThat(send(admin, "POST", restorePath, confirm, csrf, Map.of()).statusCode()).isEqualTo(428);
        var accepted = send(admin, "POST", restorePath, confirm, csrf, Map.of("If-Match", "\"" + checked.path("currentDataRevision").asText() + "\"", "Idempotency-Key", "http-restore-1"));
        assertThat(accepted.statusCode()).isEqualTo(202);
        String id = json(accepted).path("data").path("operationId").asText();
        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(20)).until(() -> operations.operation(id).data().path("status").asText().equals("succeeded"));
        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(10)).until(() -> send(admin, "GET", "/api/v1/admin/session", null, null, Map.of()).statusCode() == 401);
        HttpClient newLogin = browser(); login(newLogin);
        assertThat(send(newLogin, "GET", "/api/v1/admin/operations/" + id, null, null, Map.of()).statusCode()).isEqualTo(200);
        assertThat(store.list("admin-session")).hasSize(1);
    }

    @Test void backupAndAuditListsUseEnvelopesAndDoNotReturnInternalArchivePaths() throws Exception {
        HttpClient admin = browser(); login(admin);
        operations.backupNow("http-list");
        var result = send(admin, "GET", "/api/v1/admin/backups?page=1&pageSize=1", null, null, Map.of());
        assertThat(result.statusCode()).isEqualTo(200);
        JsonNode body = json(result);
        assertThat(body.path("page").path("size").asInt()).isEqualTo(1);
        assertThat(body.path("data").path("items").isArray()).isTrue();
        assertThat(body.path("data").path("items").get(0).has("archiveName")).isFalse();
        assertThat(send(admin, "GET", "/api/v1/admin/audit-logs?from=invalid", null, null, Map.of()).statusCode()).isEqualTo(400);
        assertThat(send(browser(), "GET", "/api/v1/admin/backups", null, null, Map.of()).statusCode()).isEqualTo(401);
    }

    private HttpClient browser() { return HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).connectTimeout(Duration.ofSeconds(5)).build(); }
    private String login(HttpClient client) throws Exception {
        var response = send(client, "POST", "/api/v1/admin/session", Jsons.object().put("username", "test-operator").put("password", "Local-test-admin-123"), null, Map.of());
        assertThat(response.statusCode()).isEqualTo(200);
        return json(response).path("data").path("csrfToken").asText();
    }
    private HttpResponse<byte[]> send(HttpClient client, String method, String path, ObjectNode body, String csrf, Map<String, String> headers) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).timeout(Duration.ofSeconds(20)).header("Origin", "http://127.0.0.1:8080");
        if (csrf != null) { request.header("X-CSRF-Token", csrf); }
        headers.forEach(request::header);
        if (body != null) { request.header("Content-Type", "application/json"); }
        return client.send(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body.toString())).build(), HttpResponse.BodyHandlers.ofByteArray());
    }
    private JsonNode json(HttpResponse<byte[]> response) throws Exception { return mapper.readTree(response.body()); }
}
