package com.myblog.media;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.security.Passwords;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** Real TCP HTTP, JDBC MySQL and disk files; no MockMvc or security doubles. */
abstract class MediaReviewHttpSupport extends MySqlIntegrationSupport {
    static final Path DATA = MediaTestStorage.root();
    @DynamicPropertySource static void settings(DynamicPropertyRegistry properties) {
        properties.add("blog.data-dir", () -> DATA.toString()); properties.add("blog.public-origin", () -> "http://127.0.0.1:8080");
    }
    @LocalServerPort int port;
    @Autowired DocumentStore store;
    @Autowired Passwords passwords;
    @Autowired ObjectMapper mapper;
    HttpClient admin;
    final HttpClient visitor = HttpClient.newHttpClient();
    String csrf;
    @BeforeEach void login() throws Exception {
        ObjectNode account = Jsons.object().put("username", "media-test").put("passwordHash", passwords.hash("test-only-media-7914")).put("generation", UUID.randomUUID().toString());
        var existing = store.find("admin", "main");
        if (existing.isEmpty()) store.create("admin", "main", account); else store.update("admin", "main", existing.get().revision(), account);
        admin = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
        var result = request(admin, "POST", "/api/v1/admin/session", "{\"username\":\"media-test\",\"password\":\"test-only-media-7914\"}", null);
        assertEquals(200, result.statusCode(), result.body()); csrf = parse(result).path("data").path("csrfToken").asText();
    }
    HttpResponse<String> request(HttpClient client, String method, String path, String body, String revision) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).header("Origin", "http://127.0.0.1:8080");
        if (method.equals("POST")) builder.header("Idempotency-Key", UUID.randomUUID().toString());
        if (body != null) builder.header("Content-Type", "application/json");
        if (csrf != null && client == admin) builder.header("X-CSRF-Token", csrf);
        if (revision != null) builder.header("If-Match", "\"" + revision + "\"");
        return client.send(builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
    JsonNode parse(HttpResponse<String> response) throws Exception { return mapper.readTree(response.body()); }
    HttpResponse<byte[]> bytes(String method, String path, String range) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)); if (range != null) builder.header("Range", range);
        return visitor.send(builder.method(method, HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.ofByteArray());
    }
    JsonNode data(HttpResponse<String> response, int expected) throws Exception {
        assertEquals(expected, response.statusCode(), response.body()); return parse(response).path("data");
    }
    JsonNode get(String path) throws Exception { return data(request(admin, "GET", "/api/v1/admin/" + path, null, null), 200); }
    String rev(JsonNode node) { return node.path("revision").asText(); }
    JsonNode createContent(String mediaId) throws Exception {
        ObjectNode input = Jsons.object().put("type", "article");
        ObjectNode working = input.putObject("workingCopy").put("title", "Review article").put("bodyMarkdown", mediaId == null ? "Review body" : "![image](media:" + mediaId + ")");
        if (mediaId != null) working.put("coverMediaId", mediaId);
        return data(request(admin, "POST", "/api/v1/admin/contents", input.toString(), null), 201);
    }
    JsonNode publish(JsonNode content, String mediaId) throws Exception {
        ObjectNode body = Jsons.object().put("revision", rev(content));
        if (mediaId != null) body.putArray("confirmPublicMediaIds").add(mediaId);
        return data(request(admin, "POST", "/api/v1/admin/contents/" + content.path("id").asText() + "/publish", body.toString(), rev(content)), 200);
    }
    Map<String, List<com.myblog.core.Document>> snapshot() {
        Map<String, List<com.myblog.core.Document>> result = new TreeMap<>();
        for (String kind : List.of("content", "content-version", "content-link", "curation", "media", "series", "collection", "profile", "site", "audit")) result.put(kind, store.list(kind));
        return result;
    }
    Map<String, String> files() throws Exception {
        Map<String, String> result = new TreeMap<>();
        if (!java.nio.file.Files.exists(DATA)) return result;
        try (var paths = java.nio.file.Files.walk(DATA)) {
            for (Path path : paths.filter(java.nio.file.Files::isRegularFile).toList())
                result.put(DATA.relativize(path).toString(), HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(java.nio.file.Files.readAllBytes(path))));
        }
        return result;
    }
    void invalidNoWrite(String method, String path, String body, String revision) throws Exception {
        var before = snapshot(); var beforeFiles = files(); var response = request(admin, method, path, body, revision);
        assertEquals(422, response.statusCode(), response.body());
        JsonNode error = parse(response).path("error"); assertEquals("VALIDATION_FAILED", error.path("code").asText());
        assertFalse(error.path("requestId").asText().isBlank()); assertTrue(error.path("fields").isObject());
        assertEquals(before, snapshot(), "Rejected reference must not change business documents, versions, revisions or audit");
        assertEquals(beforeFiles, files(), "Rejected reference must not alter files");
    }

    JsonNode uploadImage() throws Exception {
        var image = new java.awt.image.BufferedImage(4, 2, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var png = new java.io.ByteArrayOutputStream(); javax.imageio.ImageIO.write(image, "png", png);
        String boundary = "review-boundary";
        var body = new java.io.ByteArrayOutputStream();
        body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"description\"\r\n\r\nINTERNAL_DESCRIPTION_CANARY\r\n--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"INTERNAL_NAME_CANARY.png\"\r\nContent-Type: image/png\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(png.toByteArray()); body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        JsonNode uploaded = data(multipart(boundary, body.toByteArray()), 201);
        assertTrue(java.nio.file.Files.isRegularFile(DATA.resolve("uploads").resolve(uploaded.path("id").asText()).resolve("original")));
        return uploaded;
    }
    HttpResponse<String> multipart(String boundary, byte[] body) throws Exception {
        return admin.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/media"))
            .header("Origin", "http://127.0.0.1:8080").header("X-CSRF-Token", csrf).header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
    void publicShape(JsonNode node, String id) {
        Set<String> fields = new HashSet<>(); node.fieldNames().forEachRemaining(fields::add);
        assertEquals(Set.of("id", "url", "mime"), fields, node.toString()); assertEquals(id, node.path("id").asText());
        assertEquals("image/png", node.path("mime").asText()); assertTrue(node.path("url").asText().startsWith("/api/v1/media/" + id + "/file"));
    }
    JsonNode publicData(String path) throws Exception {
        var response = request(visitor, "GET", "/api/v1/" + path, null, null);
        JsonNode result = data(response, 200);
        assertFalse(response.body().contains("INTERNAL_DESCRIPTION_CANARY"), response.body()); assertFalse(response.body().contains("INTERNAL_NAME_CANARY"), response.body()); return result;
    }

}

class MediaReviewHttpIT extends MediaReviewHttpSupport {
    @Test void absentAndMalformedMediaOnContentPatchAre422AndAtomic() throws Exception {
        JsonNode content = createContent(null); String path = "/api/v1/admin/contents/" + content.path("id").asText();
        for (String id : List.of("m_absent_review", "../invalid")) {
            invalidNoWrite("PATCH", path, "{\"workingCopy\":{\"coverMediaId\":\"" + id + "\"}}", rev(content));
            invalidNoWrite("PATCH", path, "{\"workingCopy\":{\"bodyMarkdown\":\"![x](media:m_absent_review)\"}}", rev(content));
        }
        assertEquals(rev(content), rev(get("contents/" + content.path("id").asText())));
        assertEquals(404, request(admin, "PATCH", "/api/v1/admin/contents/c_absent", "{\"workingCopy\":{}}", "r1").statusCode());
    }
    @Test void mediaRemovedAfterSaveMakesPublish422WithoutChangingRevisionOrHistory() throws Exception {
        JsonNode image = uploadImage(); JsonNode content = createContent(image.path("id").asText());
        // Simulate an imported historical reference with an absent media row; normal deletion blocks working-copy references.
        store.delete("media", image.path("id").asText(), rev(image));
        invalidNoWrite("POST", "/api/v1/admin/contents/" + content.path("id").asText() + "/publish", "{\"revision\":\"" + rev(content) + "\"}", rev(content));
    }
    @Test void absentSeriesCoverCreateAndUpdateAre422AndCollectionRevisionIsUnchanged() throws Exception {
        JsonNode series = data(request(admin, "POST", "/api/v1/admin/series", "{\"name\":\"review-" + UUID.randomUUID() + "\"}", null), 201);
        invalidNoWrite("POST", "/api/v1/admin/series", "{\"name\":\"bad-" + UUID.randomUUID() + "\",\"coverMediaId\":\"m_absent_review\"}", null);
        invalidNoWrite("PATCH", "/api/v1/admin/series/" + series.path("id").asText(), "{\"coverMediaId\":\"m_absent_review\"}", rev(series));
        assertEquals(404, request(admin, "PATCH", "/api/v1/admin/series/s_absent", "{\"coverMediaId\":\"m_absent_review\"}", "r1").statusCode());
    }
    @Test void absentProfileAvatarAndResumeAre422WithoutWrites() throws Exception {
        JsonNode profile = get("profile");
        invalidNoWrite("PATCH", "/api/v1/admin/profile", "{\"fields\":{\"avatar\":\"m_absent_review\"}}", rev(profile));
        invalidNoWrite("PATCH", "/api/v1/admin/profile", "{\"resume\":{\"mediaId\":\"m_absent_review\"}}", rev(profile));
    }
    @Test void absentSiteIconAndShareImageAre422WithoutWrites() throws Exception {
        JsonNode site = get("site");
        for (String field : List.of("iconMediaId", "shareImageMediaId")) invalidNoWrite("PATCH", "/api/v1/admin/site", "{\"" + field + "\":\"m_absent_review\"}", rev(site));
        assertEquals(404, request(admin, "GET", "/api/v1/admin/media/m_absent_review", null, null).statusCode());
        assertEquals(404, bytes("GET", "/api/v1/media/m_absent_review/file", null).statusCode());
    }
    @Test void seriesProfileAndSiteExposeOnlyUnifiedPublicMediaAndAdminKeepsMetadata() throws Exception {
        JsonNode image = uploadImage(); String id = image.path("id").asText();
        JsonNode series = data(request(admin, "POST", "/api/v1/admin/series", "{\"name\":\"public-" + UUID.randomUUID() + "\",\"visible\":true,\"coverMediaId\":\"" + id + "\",\"confirmPublicMediaIds\":[\"" + id + "\"]}", null), 201);
        JsonNode profile = get("profile"); data(request(admin, "PATCH", "/api/v1/admin/profile", "{\"fields\":{\"avatar\":\"" + id + "\"},\"visibility\":{\"avatar\":true},\"confirmPublicMediaIds\":[\"" + id + "\"]}", rev(profile)), 200);
        JsonNode site = get("site"); data(request(admin, "PATCH", "/api/v1/admin/site", "{\"iconMediaId\":\"" + id + "\",\"shareImageMediaId\":\"" + id + "\",\"confirmPublicMediaIds\":[\"" + id + "\"]}", rev(site)), 200);
        publicShape(publicData("series/" + series.path("id").asText()).path("cover"), id);
        JsonNode list = publicData("series?pageSize=100"); boolean found = false;
        for (JsonNode item : list.path("items")) if (item.path("id").equals(series.path("id"))) { publicShape(item.path("cover"), id); found = true; }
        assertTrue(found); publicShape(publicData("profile").path("avatar"), id);
        JsonNode publicSite = publicData("site"); publicShape(publicSite.path("icon"), id); publicShape(publicSite.path("shareImage"), id);
        JsonNode management = get("media/" + id); assertEquals("INTERNAL_NAME_CANARY.png", management.path("name").asText()); assertEquals("INTERNAL_DESCRIPTION_CANARY", management.path("description").asText());
        assertTrue(management.path("size").asLong() > 0); assertEquals(3, management.path("variants").size());
    }
    @Test void missingMultipartFileIs400AndDoesNotCreateDocumentsOrFiles() throws Exception {
        var before = snapshot(); var beforeFiles = files();
        String body = "--missing-boundary\r\nContent-Disposition: form-data; name=\"description\"\r\n\r\nPRIVATE_MULTIPART_CANARY\r\n--missing-boundary--\r\n";
        var response = multipart("missing-boundary", body.getBytes(StandardCharsets.UTF_8));
        assertEquals(400, response.statusCode(), response.body()); assertEquals("INVALID_REQUEST", parse(response).path("error").path("code").asText());
        assertFalse(response.body().contains("PRIVATE_MULTIPART_CANARY")); assertEquals(before, snapshot()); assertEquals(beforeFiles, files());
    }
    @Test void malformedMultipartIs400WithoutEchoingInput() throws Exception {
        var before = snapshot(); var beforeFiles = files(); var response = multipart("broken-boundary", "--broken-boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"PRIVATE_MULTIPART_CANARY.png\"\r\nContent-Type: image/png\r\n\r\ntruncated-file-without-closing-boundary".getBytes(StandardCharsets.UTF_8));
        assertEquals(400, response.statusCode(), response.body()); assertEquals("INVALID_REQUEST", parse(response).path("error").path("code").asText());
        assertFalse(response.body().contains("PRIVATE_MULTIPART_CANARY")); assertEquals(before, snapshot()); assertEquals(beforeFiles, files());
    }
}
