package com.myblog.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.security.Passwords;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import java.net.URI;
import java.net.http.*;
import java.util.Map;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties="blog.content.scheduler-enabled=false")
@Import(ContentLifecycleIT.Dependencies.class)
@EnabledIfEnvironmentVariable(named="BLOG_TEST_DB_URL", matches=".+")
class ContentHttpIT extends MySqlIntegrationSupport {
    @LocalServerPort int port;
    @Autowired DocumentStore store;
    @Autowired Passwords passwords;
    @Autowired ContentService content;
    @Autowired ObjectMapper json;
    private final HttpClient http = HttpClient.newHttpClient();
    private String adminCookie, csrf;
    private static final String ORIGIN = "http://127.0.0.1:8080";

    @BeforeEach void login() throws Exception {
        String raw = "isolated-test-password-" + System.nanoTime();
        ObjectNode admin = Jsons.object().put("username", "content_test").put("passwordHash", passwords.hash(raw)).put("generation", "g-" + System.nanoTime());
        var existing = store.find("admin", "main");
        if (existing.isPresent()) store.update("admin", "main", existing.get().revision(), admin);
        else store.create("admin", "main", admin);
        HttpResponse<String> response = send("POST", "/api/v1/admin/session", Jsons.object().put("username", "content_test").put("password", raw), Map.of("Origin", ORIGIN));
        assertThat(response.statusCode()).isEqualTo(200);
        adminCookie = response.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
        csrf = data(response).path("csrfToken").asText();
    }

    @Test void publishAndHistoryReplayWithoutCreatingDuplicateVersions() throws Exception {
        JsonNode draft = create(); String id = draft.path("id").asText(), revision = draft.path("revision").asText();
        ObjectNode payload = Jsons.object().put("revision", revision);
        Map<String, String> headers = adminHeaders(revision, "publish-" + id);
        var first = send("POST", "/api/v1/admin/contents/" + id + "/publish", payload, headers);
        var replay = send("POST", "/api/v1/admin/contents/" + id + "/publish", payload, headers);
        assertThat(first.statusCode()).isEqualTo(200); assertThat(replay.statusCode()).isEqualTo(200);
        assertThat(replay.body()).isEqualTo(first.body()); assertThat(content.versions(id)).hasSize(1);
        var conflict = send("POST", "/api/v1/admin/contents/" + id + "/publish", Jsons.object().put("revision", revision).put("showUpdatedAt", true), headers);
        assertThat(conflict.statusCode()).isEqualTo(409);
        String current = data(first).path("revision").asText();
        var versionHeaders = adminHeaders(current, "version-" + id);
        var saved = send("POST", "/api/v1/admin/contents/" + id + "/versions", Jsons.object().put("revision", current), versionHeaders);
        var savedAgain = send("POST", "/api/v1/admin/contents/" + id + "/versions", Jsons.object().put("revision", current), versionHeaders);
        assertThat(saved.statusCode()).isEqualTo(200); assertThat(savedAgain.body()).isEqualTo(saved.body());
        assertThat(content.versions(id)).hasSize(2);
    }

    @Test void draftAndProtectedBodyHaveDistinct404And403WithSafeEnvelope() throws Exception {
        JsonNode draft = create(); String id = draft.path("id").asText();
        var invisible = send("GET", "/api/v1/contents/" + id + "/body", null, Map.of());
        assertThat(invisible.statusCode()).isEqualTo(404); assertThat(json.readTree(invisible.body()).path("error").path("code").asText()).isEqualTo("NOT_FOUND");
        var setPassword = send("PUT", "/api/v1/admin/contents/" + id + "/access", Jsons.object().put("mode", "password").put("password", "content-secret-password"), adminHeaders(draft.path("revision").asText(), null));
        String revision = data(setPassword).path("revision").asText();
        var published = send("POST", "/api/v1/admin/contents/" + id + "/publish", Jsons.object().put("revision", revision), adminHeaders(revision, "publish-" + id));
        assertThat(published.statusCode()).isEqualTo(200);
        var locked = send("GET", "/api/v1/contents/" + id + "/body", null, Map.of()); assertThat(locked.statusCode()).isEqualTo(403);
        assertThat(locked.body()).doesNotContain("protected body", "passwordHash", "content-secret-password");
        var unlocked = send("POST", "/api/v1/contents/" + id + "/unlock", Jsons.object().put("password", "content-secret-password"), Map.of("Origin", ORIGIN));
        assertThat(unlocked.statusCode()).isEqualTo(200); assertThat(unlocked.body()).doesNotContain("content-secret-password", "token");
        String cookie = unlocked.headers().firstValue("Set-Cookie").orElseThrow(); assertThat(cookie).contains("HttpOnly", "Max-Age=604800");
        var readable = send("GET", "/api/v1/contents/" + id + "/body", null, Map.of("Cookie", cookie.split(";", 2)[0]));
        assertThat(data(readable).path("bodyMarkdown").asText()).isEqualTo("protected body");
        assertThat(readable.headers().firstValue("Cache-Control").orElseThrow()).contains("no-store");
        var crossOrigin = send("POST", "/api/v1/contents/" + id + "/unlock", Jsons.object().put("password", "content-secret-password"), Map.of("Origin", "https://evil.invalid"));
        assertThat(crossOrigin.statusCode()).isEqualTo(403);
    }

    @Test void malformedConfirmationIs400AndDoesNotChangeRevision() throws Exception {
        JsonNode draft = create(); String id = draft.path("id").asText(), revision = draft.path("revision").asText();
        ObjectNode input = Jsons.object().put("revision", revision); input.putNull("confirmPublicMediaIds");
        var response = send("POST", "/api/v1/admin/contents/" + id + "/publish", input, adminHeaders(revision, "bad-" + id));
        assertThat(response.statusCode()).isEqualTo(400);
        assertThat(content.editableDocument(id).revision()).isEqualTo(revision);
        assertThat(content.versions(id)).isEmpty();
    }

    @Test void oldRevisionAndMissingRevisionAreRejectedAndRestoreReplayIsStable() throws Exception {
        JsonNode draft = create(); String id = draft.path("id").asText(), revision = draft.path("revision").asText();
        String path = "/api/v1/admin/contents/" + id; ObjectNode patch = Jsons.object(); patch.putObject("workingCopy").put("bodyMarkdown", "updated");
        var missing = send("PATCH", path, patch, adminHeaders(null, null)); assertThat(missing.statusCode()).isEqualTo(428);
        var saved = send("PATCH", path, patch, adminHeaders(revision, null)); assertThat(saved.statusCode()).isEqualTo(200);
        var stale = send("PATCH", path, patch, adminHeaders(revision, null)); assertThat(stale.statusCode()).isEqualTo(409);
        var trashed = send("DELETE", path, null, adminHeaders(data(saved).path("revision").asText(), null));
        String trashRevision = data(trashed).path("revision").asText();
        var headers = adminHeaders(trashRevision, "restore-" + id);
        var restored = send("POST", "/api/v1/admin/trash/" + id + "/restore", Jsons.object(), headers);
        var repeated = send("POST", "/api/v1/admin/trash/" + id + "/restore", Jsons.object(), headers);
        assertThat(restored.statusCode()).isEqualTo(200); assertThat(repeated.body()).isEqualTo(restored.body());
        assertThat(data(restored).path("status").asText()).isEqualTo("draft");
    }

    @Test void retryReplayPreserves202AndDoesNotRepublish() throws Exception {
        JsonNode draft = create(); String id = draft.path("id").asText();
        Document scheduled = content.putSchedule(id, draft.path("revision").asText(), Jsons.object().put("publishAt", "2026-12-08T10:00:00Z"));
        // Explicitly advance the injected test clock past the five minute window.
        contentClock().advance(java.time.Duration.between(contentClock().instant(), java.time.Instant.parse("2026-12-08T10:06:00Z")).getSeconds());
        content.runDueTasks(); Document failed = content.editableDocument(id);
        assertThat(failed.data().path("schedule").path("status").asText()).isEqualTo("failed");
        ObjectNode body = Jsons.object().put("revision", failed.revision()); var headers = adminHeaders(failed.revision(), "retry-" + id);
        var one = send("POST", "/api/v1/admin/contents/" + id + "/schedule/retry", body, headers);
        content.runDueTasks();
        var two = send("POST", "/api/v1/admin/contents/" + id + "/schedule/retry", body, headers);
        assertThat(one.statusCode()).isEqualTo(202); assertThat(two.statusCode()).isEqualTo(202); assertThat(two.body()).isEqualTo(one.body());
        assertThat(content.versions(id)).hasSize(1);
    }

    @Test void createReplayPreserves201AndCreatesOneDraft() throws Exception {
        ObjectNode input = Jsons.object().put("type", "note"); input.putObject("workingCopy").put("bodyMarkdown", "create once");
        var headers = adminHeaders(null, "create-" + System.nanoTime());
        int before = store.list("content").size();
        var one = send("POST", "/api/v1/admin/contents", input, headers);
        var two = send("POST", "/api/v1/admin/contents", input, headers);
        assertThat(one.statusCode()).isEqualTo(201); assertThat(two.statusCode()).isEqualTo(201);
        assertThat(two.body()).isEqualTo(one.body()); assertThat(store.list("content")).hasSize(before + 1);
    }

    @Test void anonymousReadsDoNotInvalidateTheAdministratorsEditingRevision() throws Exception {
        JsonNode draft = create(); String id = draft.path("id").asText(), revision = draft.path("revision").asText();
        var published = send("POST", "/api/v1/admin/contents/" + id + "/publish", Jsons.object().put("revision", revision), adminHeaders(revision, "publish-" + id));
        assertThat(published.statusCode()).isEqualTo(200);
        String path = "/api/v1/admin/contents/" + id;
        var editing = send("GET", path, null, adminHeaders(null, null));
        String editingRevision = data(editing).path("revision").asText();

        var counted = send("POST", "/api/v1/contents/" + id + "/reads", null, Map.of());
        assertThat(counted.statusCode()).isEqualTo(200); assertThat(data(counted).path("counted").asBoolean()).isTrue();
        String browserCookie = counted.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
        var duplicate = send("POST", "/api/v1/contents/" + id + "/reads", null, Map.of("Cookie", browserCookie));
        assertThat(data(duplicate).path("counted").asBoolean()).isFalse();
        var adminRead = send("POST", "/api/v1/contents/" + id + "/reads", null, adminHeaders(null, null));
        assertThat(data(adminRead).path("counted").asBoolean()).isFalse();

        ObjectNode patch = Jsons.object(); patch.putObject("workingCopy").put("bodyMarkdown", "editing continues after reader view");
        var saved = send("PATCH", path, patch, adminHeaders(editingRevision, null));
        assertThat(saved.statusCode()).isEqualTo(200);
        assertThat(data(saved).path("readCount").asLong()).isEqualTo(1);
        assertThat(data(saved).path("workingCopy").path("bodyMarkdown").asText()).isEqualTo("editing continues after reader view");
        assertThat(data(saved).path("revision").asText()).isNotEqualTo(editingRevision);
        var staleEdit = send("PATCH", path, patch, adminHeaders(editingRevision, null));
        assertThat(staleEdit.statusCode()).isEqualTo(409);
    }

    @Autowired ContentLifecycleIT.MutableClock mutableClock;
    private ContentLifecycleIT.MutableClock contentClock() { return mutableClock; }
    private JsonNode create() throws Exception {
        ObjectNode input = Jsons.object().put("type", "note"); input.putObject("workingCopy").put("bodyMarkdown", "protected body");
        var response = send("POST", "/api/v1/admin/contents", input, adminHeaders(null, null)); assertThat(response.statusCode()).isEqualTo(201); return data(response);
    }
    private JsonNode data(HttpResponse<String> response) throws Exception { return json.readTree(response.body()).path("data"); }
    private Map<String, String> adminHeaders(String revision, String key) {
        var headers = new java.util.LinkedHashMap<String, String>(); headers.put("Cookie", adminCookie); headers.put("X-CSRF-Token", csrf); headers.put("Origin", ORIGIN);
        if (revision != null) headers.put("If-Match", "\"" + revision + "\""); if (key != null) headers.put("Idempotency-Key", key); return headers;
    }
    private HttpResponse<String> send(String method, String path, ObjectNode input, Map<String, String> headers) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)); headers.forEach(request::header);
        request.header("Content-Type", "application/json").method(method, input == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(input.toString()));
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }
}
