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
class MediaHttpIT extends MySqlIntegrationSupport {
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
        if (body != null) builder.header("Content-Type", "application/json");
        if (csrf != null && client == admin) builder.header("X-CSRF-Token", csrf);
        if (revision != null) builder.header("If-Match", "\"" + revision + "\"");
        return client.send(builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
    JsonNode parse(HttpResponse<String> response) throws Exception { return mapper.readTree(response.body()); }
    JsonNode uploadPdf() throws Exception {
        String boundary = "media-boundary-123";
        String body = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"resume.pdf\"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\ncontent\n%%EOF\r\n--" + boundary + "--\r\n";
        var response = admin.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/media"))
            .header("Origin", "http://127.0.0.1:8080").header("X-CSRF-Token", csrf).header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(201, response.statusCode(), response.body()); return parse(response).path("data");
    }
    HttpResponse<byte[]> bytes(String method, String path, String range) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)); if (range != null) builder.header("Range", range);
        return visitor.send(builder.method(method, HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.ofByteArray());
    }
    @Test void adminEndpointsRequireAuthenticationAndPrivateFilesNeverBypassIt() throws Exception {
        for (String path : List.of("media", "categories", "tags", "curation", "series", "profile", "site"))
            assertEquals(401, request(visitor, "GET", "/api/v1/admin/" + path, null, null).statusCode(), path);
        JsonNode file = uploadPdf(); String id = file.path("id").asText();
        assertEquals("private", file.path("visibility").asText());
        assertFalse(file.toString().contains(DATA.toString()));
        for (String variant : List.of("original", "display", "thumbnail")) for (String method : List.of("GET", "HEAD"))
            assertEquals(403, bytes(method, "/api/v1/media/" + id + "/file?variant=" + variant + "&contentId=c_forged", "bytes=0-3").statusCode());
        assertEquals(404, bytes("GET", "/api/v1/media/m_absent/file", null).statusCode());
        assertEquals(404, bytes("HEAD", "/api/v1/media/m_absent/file", "bytes=0-3").statusCode());
        var policy = parse(request(admin, "GET", "/api/v1/admin/media", null, null)).path("uploadPolicy");
        assertTrue(policy.path("maxPdfBytes").asLong() > 0); assertTrue(policy.path("allowedTypes").toString().contains("application/pdf"));
    }
    @Test void resumeConfirmationHasActualReasonsAndEveryByteRouteRevokesWhenDisabled() throws Exception {
        JsonNode file = uploadPdf(); String id = file.path("id").asText();
        String revision = parse(request(admin, "GET", "/api/v1/admin/profile", null, null)).path("data").path("revision").asText();
        String body = "{\"resume\":{\"mediaId\":\"" + id + "\",\"downloadEnabled\":true}}";
        var missing = request(admin, "PATCH", "/api/v1/admin/profile", body, revision);
        assertEquals(409, missing.statusCode(), missing.body());
        JsonNode reason = parse(missing).path("error").path("fields").path("media").get(0);
        assertEquals(id, reason.path("id").asText()); assertEquals("resume", reason.path("publicReasons").get(0).path("role").asText());
        assertFalse(reason.path("publicReasons").get(0).has("contentId"));
        ObjectNode confirmed = (ObjectNode) mapper.readTree(body); confirmed.putArray("confirmPublicMediaIds").add(id);
        var result = request(admin, "PATCH", "/api/v1/admin/profile", confirmed.toString(), revision);
        assertEquals(200, result.statusCode(), result.body());
        assertEquals(200, bytes("GET", "/api/v1/resume/download", null).statusCode());
        var head = bytes("HEAD", "/api/v1/media/" + id + "/file", null); assertEquals(200, head.statusCode()); assertEquals(0, head.body().length);
        var range = bytes("GET", "/api/v1/media/" + id + "/file", "bytes=0-4");
        assertEquals(206, range.statusCode()); assertEquals("%PDF-", new String(range.body(), StandardCharsets.US_ASCII));
        assertTrue(range.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
        assertEquals("nosniff", range.headers().firstValue("X-Content-Type-Options").orElse(""));
        assertTrue(range.headers().firstValue("Content-Range").orElse("").startsWith("bytes 0-4/"));
        assertEquals(416, bytes("GET", "/api/v1/media/" + id + "/file", "bytes=99999-").statusCode());
        var closed = request(admin, "PATCH", "/api/v1/admin/profile", "{\"resume\":{\"downloadEnabled\":false}}", parse(result).path("data").path("revision").asText());
        assertEquals(200, closed.statusCode(), closed.body());
        assertEquals(404, bytes("GET", "/api/v1/resume/download", null).statusCode());
        assertEquals(403, bytes("HEAD", "/api/v1/media/" + id + "/file", "bytes=0-4").statusCode());
    }
    @Test void staleRevisionAndMalformedConfirmationCannotChangeProfile() throws Exception {
        String revision = parse(request(admin, "GET", "/api/v1/admin/profile", null, null)).path("data").path("revision").asText();
        assertEquals(428, request(admin, "PATCH", "/api/v1/admin/profile", "{\"fields\":{\"nickname\":\"a\"}}", null).statusCode());
        var first = request(admin, "PATCH", "/api/v1/admin/profile", "{\"fields\":{\"nickname\":\"a\"}}", revision); assertEquals(200, first.statusCode(), first.body());
        assertEquals(409, request(admin, "PATCH", "/api/v1/admin/profile", "{\"fields\":{\"nickname\":\"b\"}}", revision).statusCode());
        String latest = parse(first).path("data").path("revision").asText();
        assertEquals(400, request(admin, "PATCH", "/api/v1/admin/profile", "{\"confirmPublicMediaIds\":null}", latest).statusCode());
        assertEquals(400, request(admin, "PATCH", "/api/v1/admin/profile", "[]", latest).statusCode());
        assertEquals("a", parse(request(admin, "GET", "/api/v1/admin/profile", null, null)).path("data").path("fields").path("nickname").asText());
        var publicResponse = request(visitor, "GET", "/api/v1/profile", null, null); assertEquals(200, publicResponse.statusCode(), publicResponse.body());
        JsonNode publicProfile = parse(publicResponse).path("data"); assertFalse(publicProfile.has("fields")); assertFalse(publicProfile.has("visibility")); assertFalse(publicProfile.has("revision"));
    }
    @Test void taxonomyAndSeriesMaintainIndependentVersionsAndDeleteOnlyAssociations() throws Exception {
        var category = request(admin, "POST", "/api/v1/admin/categories", "{\"name\":\"HTTP " + UUID.randomUUID() + "\"}", null);
        assertEquals(201, category.statusCode(), category.body());
        JsonNode cat = parse(category).path("data");
        var renamed = request(admin, "PATCH", "/api/v1/admin/categories/" + cat.path("id").asText(), "{\"name\":\"Renamed " + UUID.randomUUID() + "\"}", cat.path("revision").asText());
        assertEquals(200, renamed.statusCode(), renamed.body());
        assertEquals(204, request(admin, "DELETE", "/api/v1/admin/categories/" + cat.path("id").asText(), null, parse(renamed).path("data").path("revision").asText()).statusCode());
        assertEquals(200, request(visitor, "GET", "/api/v1/categories", null, null).statusCode());
        var tagResponse = request(admin, "POST", "/api/v1/admin/tags", "{\"name\":\"Tag " + UUID.randomUUID() + "\"}", null);
        assertEquals(201, tagResponse.statusCode(), tagResponse.body()); JsonNode tag = parse(tagResponse).path("data");
        assertTrue(parse(request(admin, "GET", "/api/v1/admin/tags", null, null)).path("data").has("revision"));
        var tagUpdate = request(admin, "PATCH", "/api/v1/admin/tags/" + tag.path("id").asText(), "{\"slug\":\"tag-" + UUID.randomUUID() + "\"}", tag.path("revision").asText());
        assertEquals(200, tagUpdate.statusCode(), tagUpdate.body());
        assertEquals(204, request(admin, "DELETE", "/api/v1/admin/tags/" + tag.path("id").asText(), null, parse(tagUpdate).path("data").path("revision").asText()).statusCode());
        assertEquals(200, request(visitor, "GET", "/api/v1/tags", null, null).statusCode());
        JsonNode curation = parse(request(admin, "GET", "/api/v1/admin/curation", null, null)).path("data");
        assertEquals(200, request(admin, "PUT", "/api/v1/admin/curation", "{\"featuredIds\":[],\"pinnedByType\":{\"article\":[],\"note\":[],\"project\":[]}}", curation.path("revision").asText()).statusCode());
        var series = request(admin, "POST", "/api/v1/admin/series", "{\"name\":\"Series " + UUID.randomUUID() + "\",\"visible\":false}", null);
        assertEquals(201, series.statusCode(), series.body()); JsonNode item = parse(series).path("data"); String id = item.path("id").asText();
        assertEquals(404, request(visitor, "GET", "/api/v1/series/" + id, null, null).statusCode());
        var visible = request(admin, "PATCH", "/api/v1/admin/series/" + id, "{\"visible\":true}", item.path("revision").asText()); assertEquals(200, visible.statusCode(), visible.body());
        ObjectNode memberBody = Jsons.object(); var memberIds = memberBody.putArray("contentIds");
        for (String type : List.of("article", "note", "project")) {
            String contentId = Jsons.id("c_"); ObjectNode data = Jsons.object().put("type", type).put("status", "draft").put("accessMode", "public"); data.putObject("workingCopy").put("title", "Unpublished"); store.create("content", contentId, data); memberIds.add(contentId);
        }
        var members = request(admin, "PUT", "/api/v1/admin/series/" + id + "/members", memberBody.toString(), parse(visible).path("data").path("revision").asText());
        assertEquals(200, members.statusCode(), members.body());
        assertEquals(3, parse(request(admin, "GET", "/api/v1/admin/series/" + id, null, null)).path("data").path("members").size());
        var directory = request(visitor, "GET", "/api/v1/series/" + id, null, null); assertEquals(200, directory.statusCode(), directory.body());
        assertEquals(0, parse(directory).path("data").path("items").size()); for (JsonNode contentId : memberIds) assertFalse(directory.body().contains(contentId.asText()));
        assertTrue(request(visitor, "GET", "/api/v1/series", null, null).body().contains(id));
        assertEquals(200, request(admin, "GET", "/api/v1/admin/series", null, null).statusCode());
        assertEquals(204, request(admin, "DELETE", "/api/v1/admin/series/" + id, null, parse(members).path("data").path("revision").asText()).statusCode());
        assertEquals(404, request(admin, "GET", "/api/v1/admin/series/" + id, null, null).statusCode());
        for (JsonNode contentId : memberIds) assertTrue(store.find("content", contentId.asText()).isPresent());
    }
    @Test void mediaMetadataAndSiteImageVariantsUseTheSamePermissionBoundary() throws Exception {
        JsonNode file = uploadPdf(); String id = file.path("id").asText();
        var updated = request(admin, "PATCH", "/api/v1/admin/media/" + id, "{\"description\":\"caption\"}", file.path("revision").asText()); assertEquals(200, updated.statusCode(), updated.body());
        assertEquals("caption", parse(request(admin, "GET", "/api/v1/admin/media/" + id, null, null)).path("data").path("description").asText());
        assertEquals(204, request(admin, "DELETE", "/api/v1/admin/media/" + id, "{}", parse(updated).path("data").path("revision").asText()).statusCode());
        assertEquals(404, bytes("GET", "/api/v1/media/" + id + "/file", null).statusCode());
        var image = new java.awt.image.BufferedImage(4, 2, java.awt.image.BufferedImage.TYPE_INT_RGB); var out = new java.io.ByteArrayOutputStream(); javax.imageio.ImageIO.write(image, "png", out);
        // Upload through the same actual HTTP multipart route used for attachments.
        String boundary = "png-boundary";
        byte[] prefix = ("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"icon.png\"\r\nContent-Type: image/png\r\n\r\n").getBytes(StandardCharsets.UTF_8);
        var multipart = new java.io.ByteArrayOutputStream(); multipart.write(prefix); multipart.write(out.toByteArray()); multipart.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        var imageUpload = admin.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/media")).header("Origin", "http://127.0.0.1:8080").header("X-CSRF-Token", csrf).header("Content-Type", "multipart/form-data; boundary=" + boundary).POST(HttpRequest.BodyPublishers.ofByteArray(multipart.toByteArray())).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(201, imageUpload.statusCode(), imageUpload.body()); String imageId = parse(imageUpload).path("data").path("id").asText();
        String revision = parse(request(admin, "GET", "/api/v1/admin/site", null, null)).path("data").path("revision").asText();
        String sitePatch = "{\"iconMediaId\":\"" + imageId + "\",\"confirmPublicMediaIds\":[\"" + imageId + "\"]}";
        var site = request(admin, "PATCH", "/api/v1/admin/site", sitePatch, revision); assertEquals(200, site.statusCode(), site.body());
        for (String variant : List.of("original", "display", "thumbnail")) {
            assertEquals(200, bytes("GET", "/api/v1/media/" + imageId + "/file?variant=" + variant, null).statusCode());
            assertEquals(200, bytes("HEAD", "/api/v1/media/" + imageId + "/file?variant=" + variant, null).statusCode());
            assertEquals(206, bytes("GET", "/api/v1/media/" + imageId + "/file?variant=" + variant, "bytes=0-7").statusCode());
        }
        JsonNode publicSite = parse(request(visitor, "GET", "/api/v1/site", null, null)).path("data"); assertEquals(imageId, publicSite.path("icon").path("id").asText()); assertFalse(publicSite.has("revision"));
        String draftId = Jsons.id("c_"); ObjectNode draft = Jsons.object().put("type", "project").put("status", "draft").put("accessMode", "public"); draft.putObject("workingCopy").put("title", "Unpublished home project"); store.create("content", draftId, draft);
        String hiddenId = Jsons.id("c_"); ObjectNode hidden = Jsons.object().put("type", "article").put("status", "published").put("accessMode", "public"); hidden.putObject("liveVersion").put("title", "Disabled section member"); store.create("content", hiddenId, hidden);
        String sections = "{\"homeSections\":[{\"id\":\"projects\",\"enabled\":true,\"contentIds\":[\"" + draftId + "\"]},{\"id\":\"articles\",\"enabled\":false,\"contentIds\":[\"" + hiddenId + "\"]}]}";
        var homeSaved = request(admin, "PATCH", "/api/v1/admin/site", sections, parse(site).path("data").path("revision").asText()); assertEquals(200, homeSaved.statusCode(), homeSaved.body());
        assertEquals(draftId, parse(homeSaved).path("data").path("homeSections").get(0).path("contentIds").get(0).asText());
        var home = request(visitor, "GET", "/api/v1/site", null, null); assertEquals(200, home.statusCode(), home.body());
        JsonNode publicSections = parse(home).path("data").path("homeSections"); assertEquals("projects", publicSections.get(0).path("id").asText()); assertEquals(0, publicSections.get(0).path("items").size()); assertEquals(0, publicSections.get(1).path("items").size());
        assertFalse(home.body().contains(draftId)); assertFalse(home.body().contains(hiddenId)); assertFalse(home.body().contains("contentIds"));
        var closed = request(admin, "PATCH", "/api/v1/admin/site", "{\"iconMediaId\":null}", parse(homeSaved).path("data").path("revision").asText()); assertEquals(200, closed.statusCode(), closed.body());
        assertEquals(403, bytes("GET", "/api/v1/media/" + imageId + "/file?variant=thumbnail", "bytes=0-7").statusCode());
    }
    @Test void repeatedCreationReplays201AndTheSameResourceWithoutDuplicatingAudit() throws Exception {
        for (String path : List.of("categories", "tags", "series")) {
            String name = "Idempotent " + UUID.randomUUID(), key = UUID.randomUUID().toString(); String body = "{\"name\":\"" + name + "\"}";
            var first = postWithKey(path, body, key); var second = postWithKey(path, body, key);
            assertEquals(201, first.statusCode(), first.body()); assertEquals(201, second.statusCode(), second.body()); assertEquals(first.body(), second.body());
            var conflict = postWithKey(path, "{\"name\":\"different\"}", key); assertEquals(409, conflict.statusCode()); assertEquals("IDEMPOTENCY_CONFLICT", parse(conflict).path("error").path("code").asText());
            String kind = path.equals("categories") ? "category" : path.equals("tags") ? "tag" : "series";
            assertEquals(1, store.list(kind).stream().filter(d -> name.equals(d.data().path("name").asText())).count());
            String id = parse(first).path("data").path("id").asText();
            assertEquals(1, store.list("audit").stream().filter(d -> id.equals(d.data().path("targetId").asText())).count());
        }
    }
    HttpResponse<String> postWithKey(String path, String body, String key) throws Exception {
        return admin.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/" + path)).header("Origin", "http://127.0.0.1:8080").header("X-CSRF-Token", csrf).header("Content-Type", "application/json").header("Idempotency-Key", key).POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
}
