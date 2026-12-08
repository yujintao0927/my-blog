package com.myblog.operations;

import com.myblog.core.ApiErrors;
import com.myblog.core.ApiException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 5)
public class RestoreSafetyFilter extends OncePerRequestFilter {
    private final RestoreGate gate;
    private final ApiErrors errors;
    public RestoreSafetyFilter(RestoreGate gate, ApiErrors errors) { this.gate = gate; this.errors = errors; }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws IOException, ServletException {
        if (!gate.enterRequest()) {
            response.setHeader("Cache-Control", "no-store");
            response.setHeader("Retry-After", "2");
            errors.write(response, new ApiException(503, "TEMPORARILY_UNAVAILABLE", "Restore is running or local recovery is required"));
            return;
        }
        try { chain.doFilter(request, response); }
        finally { gate.leaveRequest(); }
    }
}
