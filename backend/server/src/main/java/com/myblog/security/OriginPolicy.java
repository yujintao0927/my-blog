package com.myblog.security;

import com.myblog.core.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class OriginPolicy {
    private final String origin;
    public OriginPolicy(@Value("${blog.public-origin}") String origin) {
        URI uri = URI.create(origin);
        if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null
                || (uri.getPath() != null && !uri.getPath().isEmpty()) || uri.getQuery() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException("BLOG_PUBLIC_ORIGIN must be an exact HTTP origin");
        }
        this.origin = origin;
    }
    public void requireSameOrigin(HttpServletRequest request) {
        if (!origin.equals(request.getHeader("Origin")) || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            throw new ApiException(403, "CSRF_FAILED", "Same-origin request required");
        }
    }
}
