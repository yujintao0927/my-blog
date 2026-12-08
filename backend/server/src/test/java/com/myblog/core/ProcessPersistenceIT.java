package com.myblog.core;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.myblog.BlogApplication;
import com.myblog.security.Passwords;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import static org.assertj.core.api.Assertions.*;

class ProcessPersistenceIT extends MySqlIntegrationSupport {
    @Autowired DocumentStore store;
    @Autowired Passwords passwords;
    @Autowired ObjectMapper mapper;
    final HttpClient client = HttpClient.newHttpClient();

    @Test void realJvmRestartReplaysPersisted201AndSessionWithoutRepeatingEffect() throws Exception {
        clearOwnedSecurity();
        store.list("core-it-effect").forEach(doc -> store.delete("core-it-effect", doc.id(), doc.revision()));
        store.create("admin", "main", Jsons.object().put("username", "admin").put("passwordHash", passwords.hash("restart-test-password")).put("generation", "g_restart"));
        String cookie, csrf, responseBody, location;
        String restartKey = Jsons.id("restart_");
        try (var first = startServer()) {
            var login = post(first.port, "/api/v1/admin/session", "{\"username\":\"admin\",\"password\":\"restart-test-password\"}", null, null, null);
            assertThat(login.statusCode()).isEqualTo(200);
            cookie = login.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
            csrf = mapper.readTree(login.body()).path("data").path("csrfToken").asText();
            var created = post(first.port, "/api/v1/admin/core-test/operations", "{}", cookie, csrf, restartKey);
            assertThat(created.statusCode()).isEqualTo(201);
            responseBody = created.body(); location = created.headers().firstValue("Location").orElseThrow();
        }
        try (var second = startServer()) {
            var replay = post(second.port, "/api/v1/admin/core-test/operations", "{}", cookie, csrf, restartKey);
            assertThat(replay.statusCode()).isEqualTo(201);
            assertThat(replay.body()).isEqualTo(responseBody);
            assertThat(replay.headers().firstValue("Location")).hasValue(location);
            assertThat(store.list("core-it-effect")).hasSize(1);
            var admin = store.find("admin", "main").orElseThrow();
            store.update("admin", "main", admin.revision(), admin.data().put("generation", "revoked-in-database"));
            assertThat(post(second.port, "/api/v1/admin/core-test/operations", "{}", cookie, csrf, restartKey).statusCode()).isEqualTo(401);
        }
    }
    @Test void cliInitializesResetsAndNeverPrintsPasswordOrHash() throws Exception {
        clearOwnedSecurity();
        String password = "cli-test-password-4321";
        assertThat(runAdmin("init", password)).isEqualTo(0);
        var initial = store.find("admin", "main").orElseThrow();
        assertThat(passwords.matches(password, initial.data().path("passwordHash").asText())).isTrue();
        assertThat(runAdmin("init", password)).isNotZero();
        store.create("admin-session", "temporary-session", Jsons.object().put("generation", initial.data().path("generation").asText()));
        assertThat(runAdmin("reset", "cli-reset-password-5442")).isEqualTo(0);
        var reset = store.find("admin", "main").orElseThrow();
        assertThat(passwords.matches("cli-reset-password-5442", reset.data().path("passwordHash").asText())).isTrue();
        assertThat(reset.data().path("generation").asText()).isNotEqualTo(initial.data().path("generation").asText());
        assertThat(store.list("admin-session")).isEmpty();
    }
    void clearOwnedSecurity() {
        for (String kind : new String[]{"admin", "admin-session", "admin-login-limit"}) store.list(kind).forEach(doc -> store.delete(kind, doc.id(), doc.revision()));
    }
    HttpResponse<String> post(int port, String path, String body, String cookie, String csrf, String key) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json").header("Origin", AccountFlowIT.ORIGIN);
        if (cookie != null) builder.header("Cookie", cookie);
        if (csrf != null) builder.header("X-CSRF-Token", csrf);
        if (key != null) builder.header("Idempotency-Key", key);
        return client.send(builder.POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
    ProcessBuilder process(Class<?> main, String... args) {
        var command = new java.util.ArrayList<String>();
        command.add(Path.of(System.getProperty("java.home"), "bin", "java").toString());
        command.add("-cp"); command.add(System.getProperty("surefire.test.class.path", System.getProperty("java.class.path")));
        command.add(main.getName()); java.util.Collections.addAll(command, args);
        var builder = new ProcessBuilder(command).redirectErrorStream(true);
        builder.environment().put("BLOG_DB_URL", System.getenv("BLOG_TEST_DB_URL"));
        return builder;
    }
    Child startServer() throws Exception {
        Path portFile = Files.createTempFile("core-test-port-", ".txt");
        Path log = Files.createTempFile("core-test-jvm-", ".log");
        var builder = process(CoreRestartServer.class);
        builder.environment().put("BLOG_CORE_TEST_PORT_FILE", portFile.toString());
        Process child = builder.redirectOutput(log.toFile()).start();
        try {
            for (int i=0; i<300; i++) {
                String port = Files.readString(portFile).trim();
                if (!port.isEmpty()) return new Child(child, Integer.parseInt(port), portFile);
                if (!child.isAlive()) throw new IllegalStateException("Test JVM exited before startup; log: " + log);
                Thread.sleep(100);
            }
            throw new IllegalStateException("Test JVM startup timeout; log: " + log);
        } catch (Exception ex) { child.destroyForcibly(); child.waitFor(10, TimeUnit.SECONDS); throw ex; }
    }
    int runAdmin(String command, String password) throws Exception {
        Path log = Files.createTempFile("core-admin-command-", ".log");
        var builder = process(BlogApplication.class, "--spring.profiles.active=test", "--blog.admin-command=" + command, "--logging.level.root=ERROR", "--spring.main.banner-mode=off");
        builder.environment().put("BLOG_ADMIN_PASSWORD", password);
        var child = builder.redirectOutput(log.toFile()).start();
        try {
            assertThat(child.waitFor(30, TimeUnit.SECONDS)).as("CLI exits without starting HTTP server").isTrue();
            assertThat(Files.readString(log)).doesNotContain(password, "$2a$", "$2b$");
            return child.exitValue();
        } finally { if (child.isAlive()) { child.destroyForcibly(); child.waitFor(10, TimeUnit.SECONDS); } }
    }
    static class Child implements AutoCloseable {
        final Process process; final int port; final Path portFile;
        Child(Process process, int port, Path portFile) { this.process = process; this.port = port; this.portFile = portFile; }
        public void close() throws Exception {
            process.destroy();
            if (!process.waitFor(10, TimeUnit.SECONDS)) { process.destroyForcibly(); assertThat(process.waitFor(10, TimeUnit.SECONDS)).isTrue(); }
            Files.deleteIfExists(portFile);
        }
    }
}
