package com.myblog.security;

import java.time.Instant;

public record AdminSession(String id, String username, String csrfToken, Instant expiresAt) {}
