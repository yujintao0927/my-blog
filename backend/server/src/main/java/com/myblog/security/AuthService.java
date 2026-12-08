package com.myblog.security;

import jakarta.servlet.http.HttpServletRequest;

public interface AuthService {
    AdminSession requireAdmin(HttpServletRequest request);
    AdminSession requireWrite(HttpServletRequest request);
    boolean isAdmin(HttpServletRequest request);
    void revokeAll();
}
