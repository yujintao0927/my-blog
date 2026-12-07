package com.myblog.security;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import jakarta.servlet.http.*;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin")
public class AccountController {
    private final ObjectProvider<DatabaseAuthService> accounts;
    private final boolean secure;
    public AccountController(ObjectProvider<DatabaseAuthService> accounts, @Value("${blog.cookie-secure}") boolean secure) { this.accounts = accounts; this.secure = secure; }
    @PostMapping("/session")
    ResponseEntity<ObjectNode> login(@RequestBody ObjectNode body, HttpServletRequest request) {
        var result = accounts.getObject().login(request, text(body, "username"), text(body, "password"));
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie(result.token(), Duration.ofDays(7))).body(session(result.session()));
    }
    @GetMapping("/session")
    ObjectNode session(HttpServletRequest request) { return session(accounts.getObject().requireAdmin(request)); }
    @DeleteMapping("/session")
    ResponseEntity<Void> logout(HttpServletRequest request) {
        accounts.getObject().logout(request);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO)).build();
    }
    @PutMapping("/password")
    ResponseEntity<ObjectNode> password(@RequestBody ObjectNode body, HttpServletRequest request) {
        accounts.getObject().changePassword(request, text(body, "currentPassword"), text(body, "newPassword"));
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO)).body(Responses.data(Jsons.object().put("sessionsRevoked", true)));
    }
    private ObjectNode session(AdminSession session) {
        ObjectNode data = Jsons.object().put("expiresAt", session.expiresAt().toString()).put("csrfToken", session.csrfToken());
        data.putObject("administrator").put("username", session.username());
        return Responses.data(data);
    }
    private String cookie(String value, Duration age) {
        return ResponseCookie.from(DatabaseAuthService.COOKIE, value).httpOnly(true).secure(secure).sameSite("Strict").path("/api/v1").maxAge(age).build().toString();
    }
    private static String text(ObjectNode body, String name) {
        if (!body.path(name).isTextual()) throw new ApiException(400, "INVALID_REQUEST", "Required text field is missing");
        return body.path(name).asText();
    }
}
