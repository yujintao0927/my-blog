package com.myblog.core;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.security.Passwords;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.*;
import static org.assertj.core.api.Assertions.*;

@Import(AccountFlowIT.TimeConfig.class)
class AccountFlowIT extends MySqlIntegrationSupport {
    static final String ORIGIN = "http://127.0.0.1:8080";
    static final String PASSWORD = "test-admin-password-839";
    @LocalServerPort int port;
    @Autowired DocumentStore store;
    @Autowired Passwords passwords;
    @Autowired ObjectMapper mapper;
    @Autowired MutableClock clock;
    final HttpClient client = HttpClient.newHttpClient();
    @BeforeEach void initializeAccount() {
        clock.now.set(Instant.parse("2026-12-07T12:00:00Z"));
        for (String kind : new String[]{"admin", "admin-session", "admin-login-limit"}) store.list(kind).forEach(doc -> store.delete(kind, doc.id(), doc.revision()));
        store.create("admin", "main", Jsons.object().put("username", "admin").put("passwordHash", passwords.hash(PASSWORD)).put("generation", Jsons.id("g_")));
    }
    @Test void sessionIsHttpOnlyFixedSevenDaysAndNeverEchoedInJson() throws Exception {
        var response = login();
        assertThat(response.statusCode()).isEqualTo(200);
        String header = response.headers().firstValue("Set-Cookie").orElseThrow();
        assertThat(header).contains("HttpOnly", "SameSite=Strict", "Max-Age=604800", "Path=/api/v1");
        String cookie = header.split(";", 2)[0];
        assertThat(response.body()).doesNotContain(cookie.substring(cookie.indexOf('=') + 1), PASSWORD, "passwordHash");
        var data = mapper.readTree(response.body()).path("data");
        assertThat(data.path("expiresAt").asText()).isEqualTo("2026-12-14T12:00:00Z");
        clock.now.set(Instant.parse("2026-12-14T11:59:59Z"));
        var read = call("GET", "/session", null, cookie, null, null);
        assertThat(read.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(read.body()).path("data").path("expiresAt").asText()).isEqualTo(data.path("expiresAt").asText());
        assertThat(read.headers().firstValue("Cache-Control")).hasValue("no-store");
        clock.now.set(Instant.parse("2026-12-14T12:00:00Z"));
        assertThat(call("GET", "/session", null, cookie, null, null).statusCode()).isEqualTo(401);
    }
    @Test void csrfAndSameOriginAreRequiredAndLogoutRevokes() throws Exception {
        var session = session(login());
        assertThat(call("DELETE", "/session", null, session.get("cookie"), null, ORIGIN).statusCode()).isEqualTo(403);
        assertThat(call("DELETE", "/session", null, session.get("cookie"), session.get("csrf"), "https://attacker.invalid").statusCode()).isEqualTo(403);
        assertThat(call("DELETE", "/session", null, session.get("cookie"), session.get("csrf"), ORIGIN).statusCode()).isEqualTo(204);
        assertThat(call("GET", "/session", null, session.get("cookie"), null, null).statusCode()).isEqualTo(401);
    }
    @Test void changePasswordRevokesBothSessionsAndValidatesCurrentAndNewPassword() throws Exception {
        var a = session(login()); var b = session(login());
        var body = Jsons.object().put("currentPassword", "wrong").put("newPassword", "replacement-password-21");
        assertThat(call("PUT", "/password", body, a.get("cookie"), a.get("csrf"), ORIGIN).statusCode()).isEqualTo(403);
        body.put("currentPassword", PASSWORD).put("newPassword", "short");
        assertThat(call("PUT", "/password", body, a.get("cookie"), a.get("csrf"), ORIGIN).statusCode()).isEqualTo(422);
        body.put("newPassword", "replacement-password-21");
        var result = call("PUT", "/password", body, a.get("cookie"), a.get("csrf"), ORIGIN);
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(result.body()).path("data").path("sessionsRevoked").asBoolean()).isTrue();
        for (var value : new String[]{a.get("cookie"), b.get("cookie")}) assertThat(call("GET", "/session", null, value, null, null).statusCode()).isEqualTo(401);
        assertThat(login().statusCode()).isEqualTo(401);
        assertThat(call("POST", "/session", credentials("replacement-password-21"), null, null, ORIGIN).statusCode()).isEqualTo(200);
    }
    @Test void failedLoginsArePersistentlyRateLimitedUntilWindowExpires() throws Exception {
        for (int i = 0; i < 5; i++) assertThat(call("POST", "/session", credentials("bad"), null, null, ORIGIN).statusCode()).isEqualTo(401);
        var blocked = login();
        assertThat(blocked.statusCode()).isEqualTo(429);
        assertThat(blocked.headers().firstValue("Retry-After")).hasValue("900");
        assertThat(store.list("admin-login-limit")).hasSize(1);
        clock.now.set(clock.instant().plusSeconds(900));
        assertThat(login().statusCode()).isEqualTo(200);
    }
    @Test void malformedJsonNeverEchoesInput() throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/session"))
                .header("Origin", ORIGIN).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{\"password\":\"private-input")).build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(400);
        assertThat(response.body()).contains("INVALID_REQUEST", "requestId").doesNotContain("private-input", "Exception");
    }
    @Test void concurrentBadLoginsCannotLoseAttemptsOrReturnStorageConflicts() {
        var pending = new java.util.ArrayList<java.util.concurrent.CompletableFuture<HttpResponse<String>>>();
        for (int i=0;i<8;i++) {
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/session"))
                    .header("Origin", ORIGIN).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(credentials("bad").toString())).build();
            pending.add(client.sendAsync(request, HttpResponse.BodyHandlers.ofString()));
        }
        var codes = pending.stream().map(java.util.concurrent.CompletableFuture::join).map(HttpResponse::statusCode).toList();
        assertThat(codes).containsOnly(401, 429);
        assertThat(codes.stream().filter(code -> code == 401).count()).isEqualTo(5);
        assertThat(codes.stream().filter(code -> code == 429).count()).isEqualTo(3);
    }
    ObjectNode credentials(String password) { return Jsons.object().put("username", "admin").put("password", password); }
    HttpResponse<String> login() throws Exception { return call("POST", "/session", credentials(PASSWORD), null, null, ORIGIN); }
    Map<String,String> session(HttpResponse<String> response) throws Exception {
        assertThat(response.statusCode()).isEqualTo(200);
        return Map.of("cookie", response.headers().firstValue("Set-Cookie").orElseThrow().split(";",2)[0], "csrf", mapper.readTree(response.body()).path("data").path("csrfToken").asText());
    }
    HttpResponse<String> call(String method, String path, ObjectNode body, String cookie, String csrf, String origin) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin" + path)).timeout(Duration.ofSeconds(15));
        if (cookie != null) builder.header("Cookie", cookie);
        if (csrf != null) builder.header("X-CSRF-Token", csrf);
        if (origin != null) builder.header("Origin", origin);
        if (body != null) builder.header("Content-Type", "application/json");
        return client.send(builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body.toString())).build(), HttpResponse.BodyHandlers.ofString());
    }
    @TestConfiguration static class TimeConfig { @Bean @Primary MutableClock mutableClock() { return new MutableClock(); } }
    static class MutableClock extends Clock {
        final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-07T12:00:00Z"));
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return this; }
        public Instant instant() { return now.get(); }
    }
}
