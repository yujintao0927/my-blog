package com.myblog.security;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class DatabaseAuthService implements AuthService {
    public static final String COOKIE = "BLOG_ADMIN";
    private final DocumentStore store;
    private final Passwords passwords;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final AuditSink audit;
    private final String origin;
    private final SecureRandom random = new SecureRandom();
    private final String dummyHash;

    public DatabaseAuthService(DocumentStore store, Passwords passwords, Clock clock, TransactionTemplate tx,
                               AuditSink audit, @Value("${blog.public-origin}") String origin) {
        this.store = store; this.passwords = passwords; this.clock = clock; this.tx = tx; this.audit = audit; this.origin = origin;
        var uri = java.net.URI.create(origin);
        if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null
                || (uri.getPath() != null && !uri.getPath().isEmpty()) || uri.getQuery() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException("BLOG_PUBLIC_ORIGIN must be an exact HTTP origin");
        }
        dummyHash = passwords.hash(token());
    }
    public void requireOrigin(HttpServletRequest request) {
        if (!origin.equals(request.getHeader("Origin")) || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            throw new ApiException(403, "CSRF_FAILED", "Same-origin request required");
        }
    }
    @Override public AdminSession requireAdmin(HttpServletRequest request) {
        String token = null;
        if (request.getCookies() != null) for (Cookie cookie : request.getCookies()) if (COOKIE.equals(cookie.getName())) {
            if (token != null) throw expired();
            token = cookie.getValue();
        }
        if (token == null) throw new ApiException(401, "ADMIN_REQUIRED", "Administrator login required");
        if (!token.matches("[A-Za-z0-9_-]{43}")) throw expired();
        String key = Digests.sha256(token);
        var session = store.find("admin-session", key).orElseThrow(DatabaseAuthService::expired);
        ObjectNode data = session.data();
        Instant expiresAt = Instant.parse(data.path("expiresAt").asText());
        if (!clock.instant().isBefore(expiresAt)) throw expired();
        var admin = store.find("admin", "main").orElseThrow(DatabaseAuthService::expired);
        if (!admin.data().path("generation").asText().equals(data.path("generation").asText())) throw expired();
        return new AdminSession(key, data.path("username").asText(), data.path("csrfToken").asText(), expiresAt);
    }
    @Override public AdminSession requireWrite(HttpServletRequest request) {
        var session = requireAdmin(request);
        requireOrigin(request);
        String supplied = request.getHeader("X-CSRF-Token");
        if (supplied == null || !MessageDigest.isEqual(supplied.getBytes(StandardCharsets.UTF_8), session.csrfToken().getBytes(StandardCharsets.UTF_8))) {
            throw new ApiException(403, "CSRF_FAILED", "CSRF token required");
        }
        return session;
    }
    @Override public boolean isAdmin(HttpServletRequest request) {
        try { requireAdmin(request); return true; }
        catch (ApiException ex) { if (ex.getStatus() == 401) return false; throw ex; }
    }
    public LoginResult login(HttpServletRequest request, String username, String password) {
        requireOrigin(request);
        Object result = tx.execute(status -> {
            com.myblog.core.Document admin;
            try { admin = store.lock("admin", "main"); }
            catch (ApiException ex) {
                if (ex.getStatus() != 404) throw ex;
                passwords.matches(password, dummyHash);
                return invalidCredentials();
            }
            String limitId = Digests.sha256(request.getRemoteAddr());
            var limiter = store.find("admin-login-limit", limitId);
            Instant now = clock.instant();
            if (limiter.isPresent()) {
                var data = limiter.get().data();
                Instant until = Instant.parse(data.path("until").asText());
                if (!now.isBefore(until)) {
                    store.delete("admin-login-limit", limitId, limiter.get().revision());
                    limiter = Optional.empty();
                } else if (data.path("failures").asInt() >= 5) {
                    return new RateLimitException(Duration.between(now, until).toSeconds());
                }
            }
            boolean passwordMatches = passwords.matches(password, admin.data().path("passwordHash").asText());
            if (!passwordMatches || !admin.data().path("username").asText().equals(username)) {
                if (limiter.isPresent()) {
                    var value = limiter.get();
                    store.update("admin-login-limit", limitId, value.revision(), value.data().put("failures", value.data().path("failures").asInt() + 1));
                } else {
                    store.create("admin-login-limit", limitId, Jsons.object().put("failures", 1).put("until", now.plusSeconds(900).toString()));
                }
                return invalidCredentials();
            }
            limiter.ifPresent(value -> store.delete("admin-login-limit", value.id(), value.revision()));
            String raw = token(); String id = Digests.sha256(raw); String csrf = token();
            Instant expiry = now.plus(Duration.ofDays(7));
            store.create("admin-session", id, Jsons.object().put("username", username).put("csrfToken", csrf)
                    .put("generation", admin.data().path("generation").asText()).put("expiresAt", expiry.toString()));
            return new LoginResult(new AdminSession(id, username, csrf, expiry), raw);
        });
        if (result instanceof ApiException ex) throw ex;
        return (LoginResult) result;
    }
    public void logout(HttpServletRequest request) {
        var session = requireWrite(request);
        tx.executeWithoutResult(status -> store.find("admin-session", session.id())
                .ifPresent(value -> store.delete("admin-session", value.id(), value.revision())));
    }
    public void changePassword(HttpServletRequest request, String currentPassword, String newPassword) {
        requireWrite(request);
        Passwords.validate(newPassword);
        tx.executeWithoutResult(status -> {
            var admin = store.lock("admin", "main");
            requireWrite(request);
            if (!passwords.matches(currentPassword, admin.data().path("passwordHash").asText())) {
                throw new ApiException(403, "REAUTH_FAILED", "Current password is incorrect");
            }
            store.update("admin", "main", admin.revision(), admin.data().put("passwordHash", passwords.hash(newPassword)).put("generation", token()));
            clearSessions();
            audit.record("admin.password_changed", "main", "succeeded", Jsons.object().put("credentialsRevoked", true));
        });
    }
    @Override public void revokeAll() {
        tx.executeWithoutResult(status -> {
            store.find("admin", "main").ifPresent(ignored -> {
                var admin = store.lock("admin", "main");
                store.update("admin", "main", admin.revision(), admin.data().put("generation", token()));
            });
            clearSessions();
        });
    }
    public void bootstrap(String command, String username, String password) {
        if (!Set.of("init", "reset").contains(command)) throw new IllegalArgumentException("Admin command must be init or reset");
        if (username == null || !username.matches("[A-Za-z0-9_.-]{1,64}")) throw new IllegalArgumentException("Invalid administrator username");
        Passwords.validate(password);
        tx.executeWithoutResult(status -> {
            var existing = store.find("admin", "main");
            if (command.equals("init")) {
                if (existing.isPresent()) throw new ApiException(409, "STATE_CONFLICT", "Administrator already initialized");
                store.create("admin", "main", Jsons.object().put("username", username).put("passwordHash", passwords.hash(password)).put("generation", token()));
            } else {
                var admin = store.lock("admin", "main");
                store.update("admin", "main", admin.revision(), admin.data().put("passwordHash", passwords.hash(password)).put("generation", token()));
                clearSessions();
            }
            audit.record(command.equals("init") ? "admin.initialized" : "admin.password_reset", "main", "succeeded", Jsons.object().put("credentialsRevoked", true));
        });
    }
    private void clearSessions() { store.list("admin-session").forEach(value -> store.delete("admin-session", value.id(), value.revision())); }
    private String token() { byte[] bytes = new byte[32]; random.nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
    private static ApiException expired() { return new ApiException(401, "SESSION_EXPIRED", "Administrator session expired"); }
    private static ApiException invalidCredentials() { return new ApiException(401, "INVALID_CREDENTIALS", "Invalid username or password"); }
    public record LoginResult(AdminSession session, String token) {
        @Override public String toString() { return "LoginResult[redacted]"; }
    }
}
