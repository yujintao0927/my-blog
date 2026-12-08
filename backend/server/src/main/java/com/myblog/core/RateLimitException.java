package com.myblog.core;
public class RateLimitException extends ApiException {
    private final long retryAfter;
    public RateLimitException(long seconds) {
        super(429, "RATE_LIMITED", "Too many attempts; try again later");
        retryAfter = Math.max(1, seconds);
    }
    public long retryAfter() { return retryAfter; }
}
