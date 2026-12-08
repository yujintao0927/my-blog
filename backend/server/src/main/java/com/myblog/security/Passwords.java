package com.myblog.security;

import java.nio.charset.StandardCharsets;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import com.myblog.core.ApiException;

@Component
public class Passwords {
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
    public String hash(String raw) {
        int length = raw == null ? 0 : raw.getBytes(StandardCharsets.UTF_8).length;
        if (length < 1 || length > 72) { throw new ApiException(422, "VALIDATION_FAILED", "Password must contain 1 to 72 UTF-8 bytes"); }
        return encoder.encode(raw);
    }
    public boolean matches(String raw, String hash) {
        if (raw == null || raw.getBytes(StandardCharsets.UTF_8).length > 72 || hash == null || !hash.matches("\\$2[aby]\\$[0-9]{2}\\$[./A-Za-z0-9]{53}")) { return false; }
        return encoder.matches(raw, hash);
    }
    public static void validate(String raw) {
        int length = raw == null ? 0 : raw.getBytes(StandardCharsets.UTF_8).length;
        if (length < 12 || length > 72) {
            throw new ApiException(422, "VALIDATION_FAILED", "Password must contain 12 to 72 UTF-8 bytes");
        }
    }
}
