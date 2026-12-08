package com.myblog.media;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import java.net.*;
import java.net.http.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** Cross-owner regressions: actual ContentReader, HTTP publishing/unlocking and historical deletion. */
class MediaContentReviewHttpIT extends MediaReviewHttpSupport {
    @Test void actualPublicAndUnlockedContentDoNotExposeMediaManagementCanaries() throws Exception {
        JsonNode image = uploadImage(); String id = image.path("id").asText();
        for (boolean protectedContent : List.of(false, true)) {
            JsonNode content = createContent(id); String cid = content.path("id").asText();
            if (protectedContent) content = data(request(admin, "PUT", "/api/v1/admin/contents/" + cid + "/access", "{\"mode\":\"password\",\"password\":\"review-secret-7914\"}", rev(content)), 200);
            publish(content, id); publicShape(publicData("contents/" + cid).path("cover"), id); publicData("contents?pageSize=100");
            HttpClient reader = visitor;
            if (protectedContent) {
                assertEquals(403, request(visitor, "GET", "/api/v1/contents/" + cid + "/body", null, null).statusCode());
                reader = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
                data(request(reader, "POST", "/api/v1/contents/" + cid + "/unlock", "{\"password\":\"review-secret-7914\"}", null), 200);
            }
            var response = request(reader, "GET", "/api/v1/contents/" + cid + "/body", null, null); JsonNode body = data(response, 200);
            assertFalse(response.body().contains("INTERNAL_DESCRIPTION_CANARY"), response.body()); assertFalse(response.body().contains("INTERNAL_NAME_CANARY"), response.body());
            assertEquals(1, body.path("media").size()); publicShape(body.path("media").get(0), id);
        }
    }
    @Test void forcedHistoricalDeletionReportsMissingMediaAndRestoreCannotPublish() throws Exception {
        JsonNode image = uploadImage(); String mid = image.path("id").asText(); JsonNode published = publish(createContent(mid), mid); String cid = published.path("id").asText();
        String version = published.path("historyVersionId").asText(); assertFalse(version.isBlank());
        String path = "/api/v1/admin/contents/" + cid;
        JsonNode saved = data(request(admin, "PATCH", path, "{\"workingCopy\":{\"coverMediaId\":null,\"bodyMarkdown\":\"No media now\"}}", rev(published)), 200);
        JsonNode current = publish(saved, null); JsonNode media = get("media/" + mid);
        assertTrue(media.path("references").size() > 0);
        for (JsonNode reference : media.path("references")) assertEquals("history", reference.path("versionKind").asText());
        String confirmation = "{\"confirmReferenced\":true,\"confirmation\":{\"mediaId\":\"" + mid + "\"}}";
        assertEquals(204, request(admin, "DELETE", "/api/v1/admin/media/" + mid, confirmation, rev(media)).statusCode());
        assertEquals("deleted", store.find("media", mid).orElseThrow().data().path("status").asText());
        assertFalse(java.nio.file.Files.exists(DATA.resolve("uploads").resolve(mid)));
        String versionPath = path + "/versions/" + version;
        JsonNode history = data(request(admin, "GET", versionPath, null, null), 200);
        JsonNode restored = data(request(admin, "POST", versionPath + "/restore", "{}", rev(current)), 200);
        invalidNoWrite("POST", path + "/publish", "{\"revision\":\"" + rev(restored) + "\"}", rev(restored));
        assertAll(() -> assertEquals(List.of(mid), mapper.convertValue(history.path("missingMediaIds"), List.class)),
            () -> assertEquals(List.of(mid), mapper.convertValue(restored.path("missingMediaIds"), List.class)));
    }
}
