package com.myblog.acceptance;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.security.DatabaseAuthService;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.assertj.core.api.Assertions.*;

/** All values are synthetic acceptance fixtures; never run against a development or production database. */
abstract class AcceptanceSupport extends com.myblog.core.MySqlIntegrationSupport {
    static final String ORIGIN = "http://127.0.0.1:8080";
    static final String ADMIN_PASSWORD = "Acceptance-fixture-admin-891";
    static final String CONTENT_PASSWORD = "Acceptance-content-fixture-923";
    static final Path ROOT = temporaryRoot();
    static final ObjectMapper JSON = new ObjectMapper();
    static final Map<String, Endpoint> CATALOG = catalog();
    static final Set<String> PASSED = ConcurrentHashMap.newKeySet();
    static final Set<String> FAILED = ConcurrentHashMap.newKeySet();
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired DatabaseAuthService authentication;
    @Autowired ApplicationContext context;
    String scenario;
    Actor administrator;
    Actor anonymous;

    @RegisterExtension static final TestWatcher RESULTS = new TestWatcher() {
        public void testSuccessful(ExtensionContext context) { PASSED.add(context.getDisplayName()); }
        public void testFailed(ExtensionContext context, Throwable cause) { FAILED.add(context.getDisplayName()); }
    };
    @DynamicPropertySource static void isolatedFiles(DynamicPropertyRegistry properties) {
        properties.add("blog.data-dir", () -> ROOT.resolve("runtime").toString());
        properties.add("blog.backup-dir", () -> ROOT.resolve("backups").toString());
        properties.add("blog.public-origin", () -> ORIGIN);
    }
    @BeforeEach void initializeIsolatedFixture(TestInfo info) throws Exception {
        String url = System.getenv("BLOG_TEST_DB_URL");
        if (url == null || !URI.create(url.substring(5)).getPath().matches("/my_blog_test_acceptance_[a-z0-9_]+")) {
            throw new IllegalStateException("Acceptance requires its own my_blog_test_acceptance_ database");
        }
        scenario = info.getDisplayName();
        Files.createDirectories(Path.of("target"));
        Files.writeString(Path.of("target", "acceptance-fixture.txt"), "Synthetic acceptance fixture only\ndatabase="
                + URI.create(url.substring(5)).getPath().substring(1) + "\nruntime=" + ROOT.resolve("runtime")
                + "\nbackups=" + ROOT.resolve("backups") + "\n", StandardCharsets.UTF_8);
        // The entire database belongs to this acceptance run; no other schema or business database is touched.
        jdbc.update("DELETE FROM blog_idempotency");
        jdbc.update("DELETE FROM blog_documents");
        authentication.bootstrap("init", "acceptance-admin", ADMIN_PASSWORD);
        administrator = login(ADMIN_PASSWORD);
        anonymous = new Actor();
    }
    Actor login(String password) throws Exception {
        Actor actor = new Actor();
        actor.password = password;
        Reply response = request(actor, "POST", "/admin/session", object().put("username", "acceptance-admin").put("password", password), null, null);
        expect(response, 200);
        actor.csrf = response.data().path("csrfToken").asText();
        assertThat(actor.csrf.isBlank()).as("login provides CSRF token").isFalse();
        assertThat(actor.cookies.getCookieStore().getCookies()).as("real HTTP login sets a CookieManager cookie").isNotEmpty();
        return actor;
    }
    Reply request(Actor actor, String method, String path, ObjectNode body, String revision, String key) throws Exception {
        return request(actor, method, path, body == null ? new byte[0] : body.toString().getBytes(StandardCharsets.UTF_8),
                body == null ? null : "application/json", revision, key, ORIGIN, true, Map.of());
    }
    Reply request(Actor actor, String method, String path, byte[] body, String type, String revision, String key,
                  String origin, boolean csrf, Map<String,String> headers) throws Exception {
        String resolved = path.startsWith("/rss.xml") || path.startsWith("/sitemap.xml") || path.startsWith("/c/") ? path : "/api/v1" + path;
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + resolved)).timeout(Duration.ofSeconds(30));
        if (type != null) builder.header("Content-Type", type);
        if (origin != null) builder.header("Origin", origin);
        if (csrf && actor.csrf != null) builder.header("X-CSRF-Token", actor.csrf);
        if (revision != null) builder.header("If-Match", "\"" + revision + "\"");
        if (key != null) builder.header("Idempotency-Key", key);
        headers.forEach(builder::header);
        var response = actor.client.send(builder.method(method, body.length == 0 ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofByteArray(body)).build(), HttpResponse.BodyHandlers.ofByteArray());
        CATALOG.values().stream().filter(endpoint -> endpoint.method.equals(method) && endpoint.matches(path)).findFirst()
                .ifPresent(endpoint -> endpoint.record(response.statusCode(), scenario));
        return new Reply(method, path, response.statusCode(), response.body(), response.headers());
    }
    ObjectNode get(Actor actor, String path) throws Exception { return expect(request(actor, "GET", path, null, null, null), 200).data(); }
    ObjectNode create(String type, String body) throws Exception {
        ObjectNode working = object().put("title", "Acceptance fixture " + type).put("bodyMarkdown", body)
                .put("summary", "FIXTURE_PRIVATE_SUMMARY_" + type).put("summaryPublic", false);
        working.putArray("tagIds");
        if (type.equals("project")) working.putObject("project").put("name", "Acceptance fixture project")
                .put("oneLineIntro", "FIXTURE_PRIVATE_PROJECT_INTRO").put("backgroundMarkdown", body);
        return expect(request(administrator, "POST", "/admin/contents", object().put("type", type).set("workingCopy", working), null, null), 201).data();
    }
    ObjectNode current(String id) throws Exception { return get(administrator, "/admin/contents/" + id); }
    ObjectNode publish(ObjectNode content) throws Exception {
        return expect(request(administrator, "POST", "/admin/contents/" + content.path("id").asText() + "/publish",
                object().put("revision", revision(content)), revision(content), UUID.randomUUID().toString()), 200).data();
    }
    ObjectNode protect(ObjectNode content, String password) throws Exception {
        return expect(request(administrator, "PUT", "/admin/contents/" + content.path("id").asText() + "/access",
                object().put("mode", "password").put("password", password).put("confirmPreviouslyPublic", true), revision(content), null), 200).data();
    }
    String upload(String name, String mime, byte[] bytes) throws Exception {
        String boundary = "acceptance-" + UUID.randomUUID();
        var output = new ByteArrayOutputStream();
        output.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + name + "\"\r\nContent-Type: " + mime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        output.write(bytes); output.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return expect(request(administrator, "POST", "/admin/media", output.toByteArray(), "multipart/form-data; boundary=" + boundary,
                null, null, ORIGIN, true, Map.of()), 201).data().path("id").asText();
    }
    ObjectNode awaitOperation(Actor actor, String id) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        while (System.nanoTime() < deadline) {
            Reply reply = request(actor, "GET", "/admin/operations/" + id, null, null, null);
            if (reply.status == 503) { Thread.sleep(50); continue; }
            if (reply.status == 401) { actor = login(actor.password == null ? ADMIN_PASSWORD : actor.password); continue; }
            ObjectNode data = expect(reply, 200).data();
            if (data.path("status").asText().equals("succeeded")) return data;
            assertThat(data.path("status").asText()).as("operation must not fail").isNotEqualTo("failed");
            Thread.sleep(50);
        }
        throw new AssertionError("operation did not reach a terminal result before deadline");
    }
    static Reply expect(Reply response, int status) {
        assertThat(response.status).as(response.method + " " + safePath(response.path)).isEqualTo(status);
        return response;
    }
    static void absent(String text, String... secrets) {
        for (String secret : secrets) assertThat(text.contains(secret)).as("protected canary/secret must be absent").isFalse();
    }
    static ObjectNode object() { return JSON.createObjectNode(); }
    static String revision(ObjectNode value) { return value.path("revision").asText(); }
    static String safePath(String path) { return path.split("\\?", 2)[0]; }
    static Path temporaryRoot() {
        try {
            String ownedRuntime = System.getenv("BLOG_DATA_DIR");
            if (ownedRuntime == null || ownedRuntime.isBlank()) throw new IOException("Use the owned local verification script to provide BLOG_DATA_DIR");
            return Files.createDirectories(Path.of(ownedRuntime).resolve("acceptance-fixture-" + UUID.randomUUID())).toRealPath();
        }
        catch (IOException ex) { throw new ExceptionInInitializerError(ex); }
    }
    static class Actor {
        final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        final HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).followRedirects(HttpClient.Redirect.NEVER).build();
        String csrf;
        String password;
    }
    record Reply(String method, String path, int status, byte[] bytes, HttpHeaders headers) {
        String text() { return new String(bytes, StandardCharsets.UTF_8); }
        ObjectNode json() {
            try { return (ObjectNode) JSON.readTree(bytes); }
            catch (Exception ex) { throw new AssertionError("Expected JSON response for " + method + " " + safePath(path) + " status=" + status); }
        }
        ObjectNode data() {
            var node = json().path("data");
            assertThat(node.isObject()).as("success envelope must contain object data").isTrue();
            return (ObjectNode) node;
        }
    }
    static class Endpoint {
        final String method, path;
        final Pattern pattern;
        final Map<Integer,Integer> statuses = new TreeMap<>();
        final Set<String> scenarios = new TreeSet<>();
        Endpoint(String method, String path) {
            this.method = method; this.path = path;
            pattern = Pattern.compile(Arrays.stream(path.split("\\{[^}]+}", -1)).map(Pattern::quote).reduce((a,b) -> a + "[^/]+" + b).orElseThrow());
        }
        boolean matches(String actual) { return pattern.matcher(safePath(actual)).matches(); }
        synchronized void record(int status, String scenario) { statuses.merge(status, 1, Integer::sum); scenarios.add(scenario); }
    }
    static Map<String,Endpoint> catalog() {
        try {
            Path source = Path.of("..", "api", "README.md");
            if (!Files.exists(source)) source = Path.of("backend", "api", "README.md");
            var result = new LinkedHashMap<String,Endpoint>();
            var regex = Pattern.compile("^\\| (GET|POST|PUT|PATCH|DELETE) `([^`]+)`");
            for (String line : Files.readAllLines(source, StandardCharsets.UTF_8)) {
                var match = regex.matcher(line);
                if (match.find()) result.put(match.group(1) + " " + match.group(2), new Endpoint(match.group(1), match.group(2)));
            }
            if (result.size() != 77) throw new IllegalStateException("Expected the reviewed 77-endpoint contract");
            return result;
        } catch (IOException ex) { throw new ExceptionInInitializerError(ex); }
    }
    @AfterAll static void writeCoverage() throws IOException {
        Path output = Path.of("target", "acceptance-coverage.tsv");
        Files.createDirectories(output.getParent());
        var lines = new ArrayList<String>(); lines.add("method\tpath\tobserved_status_counts\tscenarios\tscenario_results");
        for (Endpoint endpoint : CATALOG.values()) {
            String outcomes = endpoint.scenarios.stream().map(name -> FAILED.contains(name) ? "FAILED" : PASSED.contains(name) ? "PASSED" : "UNCONFIRMED").distinct().sorted().reduce((a,b)->a+","+b).orElse("NOT_REQUESTED");
            lines.add(endpoint.method + "\t" + endpoint.path + "\t" + endpoint.statuses + "\t" + String.join(";", endpoint.scenarios) + "\t" + outcomes);
        }
        Files.write(output, lines, StandardCharsets.UTF_8);
        System.out.println("Acceptance request coverage: " + CATALOG.values().stream().filter(endpoint -> !endpoint.statuses.isEmpty()).count() + "/77; details: target/acceptance-coverage.tsv");
    }
}
