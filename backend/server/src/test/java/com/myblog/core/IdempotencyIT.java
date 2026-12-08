package com.myblog.core;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.security.Passwords;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import static org.assertj.core.api.Assertions.*;

@Import(IdempotencyIT.Endpoints.class)
class IdempotencyIT extends MySqlIntegrationSupport {
    @LocalServerPort int port;
    @Autowired DocumentStore store;
    @Autowired Passwords passwords;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectProvider<DatabaseIdempotencyService> implementation;
    String cookie, csrf;
    final HttpClient client = HttpClient.newHttpClient();
    @BeforeEach void setup() throws Exception {
        for (String kind : new String[]{"admin", "admin-session", "admin-login-limit", "core-it-effect"}) store.list(kind).forEach(doc -> store.delete(kind, doc.id(), doc.revision()));
        jdbc.update("DELETE FROM blog_idempotency");
        store.create("admin", "main", Jsons.object().put("username", "admin").put("passwordHash", passwords.hash("idempotency-test-password")).put("generation", "g_test"));
        var response = client.send(HttpRequest.newBuilder(uri("/api/v1/admin/session")).header("Content-Type", "application/json").header("Origin", AccountFlowIT.ORIGIN)
                .POST(HttpRequest.BodyPublishers.ofString("{\"username\":\"admin\",\"password\":\"idempotency-test-password\"}")).build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        cookie = response.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
        csrf = mapper.readTree(response.body()).path("data").path("csrfToken").asText();
    }
    @Test void concurrentRetriesExecuteOnceAndReplayStatusBodyAndLocation() {
        List<CompletableFuture<HttpResponse<String>>> pending = new ArrayList<>();
        for (int i = 0; i < 8; i++) pending.add(client.sendAsync(request("same-key", "{\"value\":1}"), HttpResponse.BodyHandlers.ofString()));
        var responses = pending.stream().map(CompletableFuture::join).toList();
        assertThat(responses).allSatisfy(response -> {
            assertThat(response.statusCode()).isEqualTo(201);
            assertThat(response.body()).isEqualTo(responses.getFirst().body());
            assertThat(response.headers().firstValue("Location")).isEqualTo(responses.getFirst().headers().firstValue("Location"));
            assertThat(response.headers().allValues("Set-Cookie")).isEmpty();
        });
        assertThat(store.list("core-it-effect")).hasSize(1);
    }
    @Test void canonicalPayloadReplaysButChangedPayloadConflicts() throws Exception {
        var first = send("canonical", "{\"b\":2,\"a\":1}");
        var replay = send("canonical", "{\"a\":1,\"b\":2}");
        assertThat(first.statusCode()).isEqualTo(201);
        assertThat(replay.body()).isEqualTo(first.body());
        assertThat(send("canonical", "{\"a\":2,\"b\":2}").statusCode()).isEqualTo(409);
        assertThat(store.list("core-it-effect")).hasSize(1);
    }
    @Test void failureRollsBackEffectAndReservationAndNoKeyStillUsesTransaction() throws Exception {
        assertThat(send("failure", "{\"fail\":true}").statusCode()).isEqualTo(422);
        assertThat(store.list("core-it-effect")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM blog_idempotency", Integer.class)).isZero();
        assertThat(send(null, "{\"fail\":true}").statusCode()).isEqualTo(422);
        assertThat(store.list("core-it-effect")).isEmpty();
        assertThat(send("failure", "{}").statusCode()).isEqualTo(201);
    }
    @Test void replayNeverBypassesAuthenticationAndCredentialsCannotBeCached() throws Exception {
        assertThat(send("replay", "{}").statusCode()).isEqualTo(201);
        var noCsrf = HttpRequest.newBuilder(uri("/api/v1/admin/core-test/operations")).header("Cookie", cookie).header("Origin", AccountFlowIT.ORIGIN)
                .header("Content-Type", "application/json").header("Idempotency-Key", "replay").POST(HttpRequest.BodyPublishers.ofString("{}")).build();
        assertThat(client.send(noCsrf, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);
        assertThat(send("secret", "{\"unsafeHeader\":true}").statusCode()).isEqualTo(500);
        assertThat(store.list("core-it-effect")).hasSize(1);
        var session = store.list("admin-session").getFirst();
        store.delete("admin-session", session.id(), session.revision());
        assertThat(send("replay", "{}").statusCode()).isEqualTo(401);
    }
    @Test void expiredKeysCanBeReusedAndCleaned() throws Exception {
        assertThat(send("expiry", "{}").statusCode()).isEqualTo(201);
        jdbc.update("UPDATE blog_idempotency SET expires_at='2001-01-01 00:00:00'");
        assertThat(send("expiry", "{\"changed\":true}").statusCode()).isEqualTo(201);
        assertThat(store.list("core-it-effect")).hasSize(2);
        jdbc.update("UPDATE blog_idempotency SET expires_at='2001-01-01 00:00:00'");
        implementation.getObject().cleanExpired();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM blog_idempotency", Integer.class)).isZero();
    }
    @Test void differentMethodsAndPathsAreIndependentAnd202IsReplayed() throws Exception {
        assertThat(send("scope", "{\"accepted\":true}").statusCode()).isEqualTo(202);
        assertThat(send("scope", "{\"accepted\":true}").statusCode()).isEqualTo(202);
        var put = HttpRequest.newBuilder(request("scope", "{}"), (name, value) -> true).PUT(HttpRequest.BodyPublishers.ofString("{}")).build();
        assertThat(client.send(put, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(201);
        var other = HttpRequest.newBuilder(uri("/api/v1/admin/core-test/other")).header("Cookie", cookie).header("X-CSRF-Token", csrf)
                .header("Origin", AccountFlowIT.ORIGIN).header("Idempotency-Key", "scope").header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{}")).build();
        assertThat(client.send(other, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(201);
        assertThat(store.list("core-it-effect")).hasSize(3);
    }
    @Test void failedPublicConfirmationCanExtendSameKeyButSuccessfulRequestCannot() throws Exception {
        assertThat(send("confirmation", "{\"requireConfirmation\":true}").statusCode()).isEqualTo(409);
        assertThat(store.list("core-it-effect")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM blog_idempotency", Integer.class)).isZero();
        assertThat(send("confirmation", "{\"requireConfirmation\":true,\"confirmPublicMediaIds\":[\"m_1\"]}").statusCode()).isEqualTo(201);
        assertThat(send("confirmation", "{\"requireConfirmation\":true,\"confirmPublicMediaIds\":[\"m_1\",\"m_2\"]}").statusCode()).isEqualTo(409);
        assertThat(store.list("core-it-effect")).hasSize(1);
    }
    URI uri(String path) { return URI.create("http://127.0.0.1:" + port + path); }
    HttpRequest request(String key, String body) {
        var builder = HttpRequest.newBuilder(uri("/api/v1/admin/core-test/operations")).timeout(Duration.ofSeconds(30)).header("Cookie", cookie)
                .header("Origin", AccountFlowIT.ORIGIN).header("X-CSRF-Token", csrf).header("Content-Type", "application/json");
        if (key != null) builder.header("Idempotency-Key", key);
        return builder.POST(HttpRequest.BodyPublishers.ofString(body)).build();
    }
    HttpResponse<String> send(String key, String body) throws Exception { return client.send(request(key, body), HttpResponse.BodyHandlers.ofString()); }

    @TestConfiguration public static class Endpoints {
        @Bean TestEndpoint coreTestEndpoint(ObjectProvider<IdempotencyService> service, DocumentStore store) { return new TestEndpoint(service, store); }
    }
    @RestController public static class TestEndpoint {
        final ObjectProvider<IdempotencyService> provider; final DocumentStore store;
        TestEndpoint(ObjectProvider<IdempotencyService> provider, DocumentStore store) { this.provider = provider; this.store = store; }
        @RequestMapping(path={"/api/v1/admin/core-test/operations", "/api/v1/admin/core-test/other"}, method={RequestMethod.POST, RequestMethod.PUT})
        ResponseEntity<ObjectNode> operation(HttpServletRequest request, @RequestBody ObjectNode body) {
            var service = provider.getIfAvailable();
            if (service == null) return ResponseEntity.status(501).body(Jsons.object());
            HttpResult result = service.executeResponse(request, body, () -> {
                if (body.path("requireConfirmation").asBoolean() && !body.path("confirmPublicMediaIds").toString().contains("m_1")) {
                    throw new ApiException(409, "PUBLIC_MEDIA_CONFIRMATION_REQUIRED", "Explicit public media confirmation required");
                }
                var document = store.create("core-it-effect", Jsons.id("effect_"), body);
                if (body.path("fail").asBoolean()) throw new ApiException(422, "VALIDATION_FAILED", "Expected test failure");
                Map<String,String> headers = body.path("unsafeHeader").asBoolean() ? Map.of("Set-Cookie", "forbidden") : Map.of("Location", "/api/v1/admin/core-test/operations/" + document.id());
                return new HttpResult(body.path("accepted").asBoolean() ? 202 : 201, Responses.data(Responses.resource(document)), headers);
            });
            var builder = ResponseEntity.status(result.status());
            result.headers().forEach(builder::header);
            return builder.body(result.body());
        }
    }
}
