package com.myblog.security;

import com.myblog.core.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.Set;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class AdminFilter extends OncePerRequestFilter {
    private final AuthService auth;
    private final OriginPolicy origin;
    private final ApiErrors errors;
    public AdminFilter(AuthService auth, OriginPolicy origin, ApiErrors errors) { this.auth = auth; this.origin = origin; this.errors = errors; }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Referrer-Policy", "same-origin");
        try {
            String path = request.getServletPath().replaceAll(";[^/]*", "");
            if (path.equals("/api/v1/admin") || path.startsWith("/api/v1/admin/")) {
                if (path.equals("/api/v1/admin/session") && request.getMethod().equals("POST")) origin.requireSameOrigin(request);
                else if (Set.of("GET", "HEAD", "OPTIONS").contains(request.getMethod())) auth.requireAdmin(request);
                else auth.requireWrite(request);
            }
            chain.doFilter(request, response);
        } catch (ApiException ex) { errors.write(response, ex); }
        catch (DataAccessException ex) { errors.write(response, new ApiException(503, "TEMPORARILY_UNAVAILABLE", "Storage is temporarily unavailable")); }
    }
}
