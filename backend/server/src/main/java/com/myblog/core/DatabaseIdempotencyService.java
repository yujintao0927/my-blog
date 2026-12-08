package com.myblog.core;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.myblog.security.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class DatabaseIdempotencyService implements IdempotencyService {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final AuthService auth;
    private final DocumentStore store;
    private final TransactionTemplate tx;
    private final Clock clock;
    public DatabaseIdempotencyService(JdbcTemplate jdbc, ObjectMapper mapper, AuthService auth, DocumentStore store, TransactionTemplate tx, Clock clock) {
        this.jdbc = jdbc; this.mapper = mapper; this.auth = auth; this.store = store; this.tx = tx; this.clock = clock;
    }
    @Override public ObjectNode execute(HttpServletRequest request, ObjectNode payload, Supplier<ObjectNode> action) {
        return executeResponse(request, payload, () -> HttpResult.ok(action.get())).body();
    }
    @Override public HttpResult executeResponse(HttpServletRequest request, ObjectNode payload, Supplier<HttpResult> action) {
        var administrator = auth.requireWrite(request);
        String key = request.getHeader("Idempotency-Key");
        if (key != null && !key.matches("[!-~]{1,128}")) throw new ApiException(400, "INVALID_REQUEST", "Invalid Idempotency-Key");
        String identity = key == null ? null : Digests.sha256(Jsons.object().put("identity", administrator.username()).put("method", request.getMethod())
                .put("path", request.getRequestURI()).put("query", request.getQueryString()).put("key", key).toString());
        String payloadHash = Digests.sha256(canonical(payload == null ? Jsons.object() : payload).toString());
        return tx.execute(status -> {
            store.sharedBarrier();
            // Lock before checking credentials so password changes/revocation cannot race a replay.
            store.lock("admin", "main");
            auth.requireWrite(request);
            if (identity == null) return safe(action.get());
            Instant now = clock.instant();
            jdbc.update("INSERT IGNORE INTO blog_idempotency(identity_key,payload_hash,response_payload,expires_at) VALUES(?,?,NULL,?)",
                    identity, payloadHash, Timestamp.from(now.plus(Duration.ofHours(24))));
            var row = jdbc.queryForObject("SELECT payload_hash,response_payload,expires_at FROM blog_idempotency WHERE identity_key=? FOR UPDATE", (rs, index) ->
                    new Reservation(rs.getString(1), rs.getString(2), rs.getTimestamp(3).toInstant()), identity);
            if (row == null) throw new IllegalStateException("Missing idempotency reservation");
            if (now.isBefore(row.expiresAt())) {
                if (!payloadHash.equals(row.hash())) throw new ApiException(409, "IDEMPOTENCY_CONFLICT", "Idempotency-Key was used with a different request");
                if (row.response() != null) return decode(row.response());
            }
            HttpResult result = safe(action.get());
            ObjectNode saved = Jsons.object().put("status", result.status());
            saved.set("body", result.body() == null ? NullNode.instance : result.body().deepCopy());
            ObjectNode headers = saved.putObject("headers");
            result.headers().forEach(headers::put);
            jdbc.update("UPDATE blog_idempotency SET payload_hash=?,response_payload=?,expires_at=? WHERE identity_key=?", payloadHash, saved.toString(),
                    Timestamp.from(now.plus(Duration.ofHours(24))), identity);
            return result;
        });
    }
    private HttpResult safe(HttpResult result) {
        if (result == null || result.status() < 200 || result.status() >= 300) throw new IllegalStateException("Only successful responses can be persisted");
        Map<String,String> safe = new LinkedHashMap<>();
        result.headers().forEach((name, value) -> {
            String lower = name.toLowerCase(Locale.ROOT);
            if (!Set.of("location", "etag", "content-type", "retry-after").contains(lower)
                    || value == null || value.length() > 2048 || value.contains("\r") || value.contains("\n")
                    || (lower.equals("location") && (!value.startsWith("/") || value.startsWith("//") || value.contains("?") || value.contains("#")))) {
                throw new IllegalStateException("Response contains a non-cacheable header");
            }
            safe.put(name, value);
        });
        return new HttpResult(result.status(), result.body() == null ? null : result.body().deepCopy(), safe);
    }
    private HttpResult decode(String encoded) {
        try {
            var value = mapper.readTree(encoded);
            Map<String,String> headers = new LinkedHashMap<>();
            value.path("headers").fields().forEachRemaining(entry -> headers.put(entry.getKey(), entry.getValue().asText()));
            return safe(new HttpResult(value.path("status").asInt(), value.path("body").isNull() ? null : (ObjectNode) value.path("body"), headers));
        } catch (com.fasterxml.jackson.core.JsonProcessingException ex) { throw new IllegalStateException("Invalid stored idempotency response", ex); }
    }
    private JsonNode canonical(JsonNode value) {
        if (value.isObject()) {
            ObjectNode sorted = Jsons.object();
            var names = new TreeSet<String>(); value.fieldNames().forEachRemaining(names::add);
            names.forEach(name -> sorted.set(name, canonical(value.get(name))));
            return sorted;
        }
        if (value.isArray()) {
            var array = mapper.createArrayNode(); value.forEach(item -> array.add(canonical(item))); return array;
        }
        return value;
    }
    @Scheduled(fixedDelayString = "${blog.idempotency-cleanup-ms:3600000}")
    public void cleanExpired() {
        tx.executeWithoutResult(status -> { store.sharedBarrier(); jdbc.update("DELETE FROM blog_idempotency WHERE expires_at<=?", Timestamp.from(clock.instant())); });
    }
    private record Reservation(String hash, String response, Instant expiresAt) {}
}
