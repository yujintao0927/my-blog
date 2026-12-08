package com.myblog.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.security.Passwords;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.web.server.LocalServerPort;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.zip.ZipInputStream;
import java.io.ByteArrayInputStream;
import static org.assertj.core.api.Assertions.*;

/** Review regressions use the real HTTP/auth/media/operations stack, without policy replacements. */
class ContentReviewIT extends MySqlIntegrationSupport {
    @LocalServerPort int port;
    @Autowired DocumentStore store;
    @Autowired Passwords passwords;
    @Autowired ObjectMapper json;
    @Value("${blog.data-dir:${BLOG_DATA_DIR:./data}}") String dataDir;
    final HttpClient http = HttpClient.newHttpClient();
    String cookie, csrf;
    static final String ORIGIN = "http://127.0.0.1:8080";

    @BeforeEach void login() throws Exception {
        String password = "review-password-" + UUID.randomUUID();
        ObjectNode admin = Jsons.object().put("username", "review").put("passwordHash", passwords.hash(password)).put("generation", UUID.randomUUID().toString());
        var old = store.find("admin", "main");
        if (old.isPresent()) store.update("admin", "main", old.get().revision(), admin); else store.create("admin", "main", admin);
        var response = send("POST", "/api/v1/admin/session", Jsons.object().put("username", "review").put("password", password), null, false);
        assertThat(response.statusCode()).isEqualTo(200);
        cookie = response.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0]; csrf = data(response).path("csrfToken").asText();
    }

    @ParameterizedTest @ValueSource(strings={"article", "note"})
    void publishMetadataSurvivesRepublishTrashRestoreAndActualExport(String type) throws Exception {
        JsonNode draft = create(type, Jsons.object().put("title", "metadata").put("bodyMarkdown", "body"));
        String id = draft.path("id").asText(), path = admin(id), date = "2026-11-01T09:00:00+08:00";
        JsonNode published = ok(send("POST", path + "/publish", Jsons.object().put("publishedAt", date).put("showUpdatedAt", true), rev(draft), true));
        assertThat(published.path("historyVersionId")).isEqualTo(published.path("publishedVersionId"));
        JsonNode editing = ok(send("GET", path, null, null, true));
        assertMetadata(editing.path("workingCopy"), date);
        assertThat(editing.path("hasUnpublishedChanges").asBoolean()).isFalse();
        published = ok(send("POST", path + "/publish", Jsons.object(), rev(editing), true));
        assertThat(ok(send("GET", "/api/v1/contents/" + id, null, null, false)).path("publishedAt").asText()).isEqualTo(date);
        assertThat(ok(send("GET", "/api/v1/contents/" + id, null, null, false)).hasNonNull("updatedAt")).isTrue();
        JsonNode trash = ok(send("DELETE", path, null, rev(published), true));
        JsonNode restored = ok(send("POST", "/api/v1/admin/trash/" + id + "/restore", Jsons.object(), rev(trash), true));
        published = ok(send("POST", path + "/publish", Jsons.object(), rev(restored), true));
        assertMetadata(published.path("workingCopy"), date); assertMetadata(published.path("liveVersion"), date);
        ObjectNode export = Jsons.object().put("includeMedia", true); export.putArray("contentIds").add(id);
        var queued = send("POST", "/api/v1/admin/exports", export, null, true); assertThat(queued.statusCode()).isEqualTo(202);
        String operation = data(queued).path("operationId").asText();
        for (int i = 0; i < 100; i++) {
            if (ok(send("GET", "/api/v1/admin/operations/" + operation, null, null, true)).path("status").asText().equals("succeeded")) break;
            Thread.sleep(50);
        }
        var download = http.send(request("GET", "/api/v1/admin/exports/" + operation + "/download", null, null, true).build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(download.statusCode()).isEqualTo(200);
        boolean found = false;
        try (var zip = new ZipInputStream(new ByteArrayInputStream(download.body()))) {
            for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) if (entry.getName().equals("contents/" + id + ".json")) {
                assertMetadata(json.readTree(zip.readAllBytes()), date); found = true;
            }
        }
        assertThat(found).isTrue();
        JsonNode withdrawn = ok(send("POST", path + "/withdraw", null, rev(published), true));
        assertThat(withdrawn.has("schedule")).isTrue(); assertThat(withdrawn.path("schedule").isNull()).isTrue();
    }

    @Test void legitimateMarkdownCodeProseAndProjectUrlsSavePreviewAndPublish() throws Exception {
        String markdown = "ordinary one=1 onclick=example\n\n```html\n<script>alert(1)</script>\n onclick= onerror= one=1\n[x](javascript:example)\n```\n\ninline `<script>` and ``onclick=``\n\n    <script>indented sample</script>\n\n[good](https://example.com/?onload=1)";
        JsonNode draft = create("article", Jsons.object().put("title", "code").put("bodyMarkdown", "start"));
        ObjectNode working = Jsons.object().put("bodyMarkdown", markdown).put("summary", "<script>CANARY</script>").put("summaryPublic", true);
        String id = draft.path("id").asText(); JsonNode saved = ok(send("PATCH", admin(id), patch(working), rev(draft), true));
        JsonNode preview = ok(send("POST", admin(id) + "/preview", Jsons.object(), rev(saved), true));
        assertThat(preview.path("bodyMarkdown").asText()).isEqualTo(markdown);
        JsonNode published = ok(send("POST", admin(id) + "/publish", Jsons.object(), rev(saved), true));
        var body = send("GET", "/api/v1/contents/" + id + "/body", null, null, false);
        assertThat(body.headers().firstValue("Content-Type").orElseThrow()).startsWith("application/json");
        assertThat(ok(body).path("bodyMarkdown").asText()).isEqualTo(markdown);
        String rss = send("GET", "/rss.xml", null, null, false).body();
        assertThat(rss).contains("&lt;script&gt;CANARY&lt;/script&gt;").doesNotContain("<script>");
        assertThat(send("GET", published.path("url").asText(), null, null, false).body()).contains("&lt;script&gt;CANARY&lt;/script&gt;").doesNotContain("<script>", "alert(1)");
        ObjectNode project = Jsons.object(); project.putObject("project").put("name", "sample").put("sourceUrl", "https://example.com/?onload=1").put("demoUrl", "https://example.com/?one=1").put("backgroundMarkdown", markdown);
        JsonNode projectDraft = create("project", project);
        ok(send("POST", admin(projectDraft.path("id").asText()) + "/publish", Jsons.object(), rev(projectDraft), true));
    }

    @Test void unsafeMarkdownDestinationsAndRawHtmlFailWithoutWritesOrHistory() throws Exception {
        JsonNode draft = create("article", Jsons.object().put("title", "safe").put("bodyMarkdown", "safe")); String id = draft.path("id").asText();
        for (String unsafe : List.of("[bad](javascript:alert(1))", "[bad](data:text/html,evil)", "[bad][r]\n\n[r]: vbscript:evil", "[bad](jav&#97;script:evil)", "<javascript:evil>", "<script>alert(1)</script>", "<img src=x onerror=evil>", "\\`[bad](javascript:evil)`", "`unclosed\n\n[bad](javascript:evil)\n\n`")) {
            int audits = store.list("audit").size();
            var response = send("PATCH", admin(id), patch(Jsons.object().put("bodyMarkdown", unsafe)), rev(draft), true);
            assertThat(response.statusCode()).as(unsafe).isEqualTo(422);
            assertThat(json.readTree(response.body()).path("error").path("code").asText()).isEqualTo("VALIDATION_FAILED");
            assertThat(store.find("content", id).orElseThrow().revision()).isEqualTo(rev(draft));
            assertThat(store.list("audit")).hasSize(audits);
            assertThat(store.list("content-version").stream().filter(v -> v.data().path("contentId").asText().equals(id))).isEmpty();
        }
    }

    @Test void historicalTombstoneIsReportedOnReadAndRestoreAndCannotPublish() throws Exception {
        JsonNode media = upload(); String mediaId = media.path("id").asText();
        JsonNode draft = create("note", Jsons.object().put("bodyMarkdown", "![image](media:" + mediaId + ")")); String id = draft.path("id").asText();
        JsonNode published = ok(send("POST", admin(id) + "/publish", confirmations(mediaId), rev(draft), true)); String version = published.path("historyVersionId").asText();
        JsonNode saved = ok(send("PATCH", admin(id), patch(Jsons.object().put("bodyMarkdown", "removed")), rev(published), true));
        JsonNode clean = ok(send("POST", admin(id) + "/publish", Jsons.object(), rev(saved), true));
        ObjectNode delete = Jsons.object().put("confirmReferenced", true); delete.putObject("confirmation").put("mediaId", mediaId);
        String mediaRevision = rev(ok(send("GET", "/api/v1/admin/media/" + mediaId, null, null, true)));
        assertThat(send("DELETE", "/api/v1/admin/media/" + mediaId, delete, mediaRevision, true).statusCode()).isEqualTo(204);
        assertMissing(id, version, mediaId);
        JsonNode restored = ok(send("POST", admin(id) + "/versions/" + version + "/restore", Jsons.object(), rev(clean), true));
        assertThat(restored.path("missingMediaIds").toString()).contains(mediaId);
        int histories = store.list("content-version").size(), audits = store.list("audit").size();
        assertThat(send("POST", admin(id) + "/publish", confirmations(mediaId), rev(restored), true).statusCode()).isEqualTo(422);
        assertThat(store.find("content", id).orElseThrow().revision()).isEqualTo(rev(restored));
        assertThat(store.list("content-version")).hasSize(histories); assertThat(store.list("audit")).hasSize(audits);
    }

    @Test void historicalReadyMediaReportsMissingVariantFilesAndRestoreKeepsLiveUnchanged() throws Exception {
        JsonNode other = upload(); String otherId = other.path("id").asText();
        JsonNode second = create("note", Jsons.object().put("bodyMarkdown", "![image](media:" + otherId + ")")); String secondId = second.path("id").asText();
        JsonNode live = ok(send("POST", admin(secondId) + "/publish", confirmations(otherId), rev(second), true)); String history = live.path("historyVersionId").asText();
        Path thumbnail = Path.of(dataDir, "uploads", otherId, "thumbnail"); byte[] bytes = Files.readAllBytes(thumbnail);
        try {
            assertThat(ok(send("GET", admin(secondId) + "/versions/" + history, null, null, true)).path("missingMediaIds").size()).isZero();
            Files.delete(thumbnail); assertMissing(secondId, history, otherId);
            JsonNode restored = ok(send("POST", admin(secondId) + "/versions/" + history + "/restore", Jsons.object(), rev(live), true));
            assertThat(restored.path("missingMediaIds").toString()).contains(otherId);
            assertThat(restored.path("liveVersion")).isEqualTo(live.path("liveVersion"));
            int versions = store.list("content-version").size(), audits = store.list("audit").size();
            assertThat(send("POST", admin(secondId) + "/publish", confirmations(otherId), rev(restored), true).statusCode()).isEqualTo(422);
            assertThat(store.find("content", secondId).orElseThrow().revision()).isEqualTo(rev(restored));
            assertThat(store.list("content-version")).hasSize(versions); assertThat(store.list("audit")).hasSize(audits);
        }
        finally { Files.write(thumbnail, bytes); }
    }

    @Test void historicalNotReadyMediaIsReportedWithoutChangingRevision() throws Exception {
        JsonNode other = upload(); String otherId = other.path("id").asText();
        JsonNode draft = create("note", Jsons.object().put("bodyMarkdown", "![image](media:" + otherId + ")")); String id = draft.path("id").asText();
        JsonNode live = ok(send("POST", admin(id) + "/publish", confirmations(otherId), rev(draft), true));
        Document ready = store.find("media", otherId).orElseThrow();
        try {
            store.update("media", otherId, ready.revision(), ready.data().deepCopy().put("status", "processing"));
            assertMissing(id, live.path("historyVersionId").asText(), otherId);
            assertThat(store.find("content", id).orElseThrow().revision()).isEqualTo(rev(live));
        }
        finally { Document current = store.find("media", otherId).orElseThrow(); store.update("media", otherId, current.revision(), ready.data()); }
    }

    @Test void protectedCoverPreviewAndUnlockedBodyUseOnlyPublicMediaWhitelist() throws Exception {
        JsonNode media = upload(); String mid = media.path("id").asText();
        JsonNode draft = create("note", Jsons.object().put("coverMediaId", mid).put("bodyMarkdown", "![image](media:" + mid + ")")); String id = draft.path("id").asText();
        JsonNode access = ok(send("PUT", admin(id) + "/access", Jsons.object().put("mode", "password").put("password", "review-protected-password"), rev(draft), true));
        JsonNode published = ok(send("POST", admin(id) + "/publish", confirmations(mid), rev(access), true));
        for (String path : List.of("/api/v1/contents", "/api/v1/contents/" + id)) assertThat(send("GET", path, null, null, false).body()).doesNotContain("INTERNAL_MEDIA", "description", "variants");
        JsonNode cover = ok(send("GET", "/api/v1/contents/" + id, null, null, false)).path("cover"); assertMedia(cover);
        assertThat(send("GET", "/api/v1/contents/" + id + "/body", null, null, false).statusCode()).isEqualTo(403);
        assertMedia(ok(send("POST", admin(id) + "/preview", Jsons.object(), rev(published), true)).path("media").path(0));
        var unlocked = send("POST", "/api/v1/contents/" + id + "/unlock", Jsons.object().put("password", "review-protected-password"), null, false); assertThat(unlocked.statusCode()).isEqualTo(200);
        var body = http.send(request("GET", "/api/v1/contents/" + id + "/body", null, null, false).header("Cookie", unlocked.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0]).build(), HttpResponse.BodyHandlers.ofString());
        assertMedia(ok(body).path("media").path(0));
        assertThat(ok(send("GET", "/api/v1/admin/media/" + mid, null, null, true)).toString()).contains("INTERNAL_MEDIA_NOTE", "INTERNAL_MEDIA_NAME");
    }

    @Test void futureWorkingDateIsRejectedWithoutWrites() throws Exception {
        JsonNode draft = create("note", Jsons.object().put("bodyMarkdown", "date")); String id = draft.path("id").asText();
        int audits = store.list("audit").size(), histories = store.list("content-version").size();
        assertThat(send("PATCH", admin(id), patch(Jsons.object().put("publishedAt", "2099-01-01T00:00:00Z")), rev(draft), true).statusCode()).isEqualTo(422);
        assertThat(store.find("content", id).orElseThrow().revision()).isEqualTo(rev(draft));
        assertThat(send("POST", admin(id) + "/publish", Jsons.object().put("publishedAt", "2099-01-01T00:00:00Z"), rev(draft), true).statusCode()).isEqualTo(422);
        assertThat(store.find("content", id).orElseThrow().revision()).isEqualTo(rev(draft));
        assertThat(store.list("audit")).hasSize(audits); assertThat(store.list("content-version")).hasSize(histories);
    }

    @Test void accessAuditContainsOnlySafeEnum() throws Exception {
        JsonNode draft = create("note", Jsons.object().put("bodyMarkdown", "audit")); String id = draft.path("id").asText();
        ok(send("PUT", admin(id) + "/access", Jsons.object().put("mode", "password").put("password", "audit-secret-password"), rev(draft), true));
        var audit = store.list("audit").stream().filter(v -> v.data().path("action").asText().equals("content.access") && v.data().path("targetId").asText().equals(id)).findFirst().orElseThrow();
        assertThat(audit.data().path("safeDetails").path("accessMode").asText()).isEqualTo("password");
        assertThat(audit.data().toString()).doesNotContain("audit-secret-password", "passwordHash");
    }

    void assertMissing(String id, String version, String media) throws Exception { assertThat(ok(send("GET", admin(id) + "/versions/" + version, null, null, true)).path("missingMediaIds").toString()).contains(media); }
    void assertMedia(JsonNode media) { Set<String> keys = new HashSet<>(); media.fieldNames().forEachRemaining(keys::add); assertThat(keys).containsExactlyInAnyOrder("id", "url", "mime"); }
    void assertMetadata(JsonNode node, String date) { assertThat(node.path("publishedAt").asText()).isEqualTo(date); assertThat(node.path("showUpdatedAt").asBoolean()).isTrue(); }
    ObjectNode confirmations(String id) { ObjectNode out = Jsons.object(); out.putArray("confirmPublicMediaIds").add(id); return out; }
    ObjectNode patch(ObjectNode working) { ObjectNode out = Jsons.object(); out.set("workingCopy", working); return out; }
    String admin(String id) { return "/api/v1/admin/contents/" + id; }
    String rev(JsonNode node) { return node.path("revision").asText(); }
    JsonNode create(String type, ObjectNode working) throws Exception { ObjectNode input = Jsons.object().put("type", type); input.set("workingCopy", working); var response = send("POST", "/api/v1/admin/contents", input, null, true); assertThat(response.statusCode()).as(response.body()).isEqualTo(201); return data(response); }
    JsonNode upload() throws Exception {
        var bytes = new java.io.ByteArrayOutputStream(); javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(2, 2, java.awt.image.BufferedImage.TYPE_INT_RGB), "png", bytes);
        String boundary = "ReviewBoundary" + UUID.randomUUID(); var multipart = new java.io.ByteArrayOutputStream();
        multipart.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"description\"\r\n\r\nINTERNAL_MEDIA_NOTE\r\n--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"INTERNAL_MEDIA_NAME.png\"\r\nContent-Type: image/png\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        multipart.write(bytes.toByteArray()); multipart.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/media")).header("Cookie", cookie).header("X-CSRF-Token", csrf).header("Origin", ORIGIN).header("Content-Type", "multipart/form-data; boundary=" + boundary).POST(HttpRequest.BodyPublishers.ofByteArray(multipart.toByteArray()));
        var response = http.send(req.build(), HttpResponse.BodyHandlers.ofString()); assertThat(response.statusCode()).as(response.body()).isEqualTo(201); return data(response);
    }
    JsonNode data(HttpResponse<String> response) throws Exception { return json.readTree(response.body()).path("data"); }
    JsonNode ok(HttpResponse<String> response) throws Exception { assertThat(response.statusCode()).as(response.body()).isEqualTo(200); return data(response); }
    HttpResponse<String> send(String method, String path, ObjectNode input, String revision, boolean admin) throws Exception { return http.send(request(method, path, input, revision, admin).build(), HttpResponse.BodyHandlers.ofString()); }
    HttpRequest.Builder request(String method, String path, ObjectNode input, String revision, boolean admin) {
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).header("Origin", ORIGIN).header("Content-Type", "application/json");
        if (admin) req.header("Cookie", cookie).header("X-CSRF-Token", csrf).header("Idempotency-Key", UUID.randomUUID().toString());
        if (revision != null) req.header("If-Match", "\"" + revision + "\"");
        return req.method(method, input == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(input.toString()));
    }
}
