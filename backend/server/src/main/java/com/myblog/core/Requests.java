package com.myblog.core;

import jakarta.servlet.http.HttpServletRequest;

public final class Requests {
    private Requests() {}
    public static String revision(HttpServletRequest request) {
        String value = request.getHeader("If-Match");
        if (value == null || value.isBlank()) {
            throw new ApiException(428, "REVISION_REQUIRED", "If-Match revision is required");
        }
        value = value.trim();
        if (value.startsWith("\"") && value.endsWith("\"") && value.length() > 1) {
            value = value.substring(1, value.length() - 1);
        }
        try {
            if (!value.matches("r[1-9][0-9]*") || Long.parseLong(value.substring(1)) == Long.MAX_VALUE) throw new NumberFormatException();
        } catch (NumberFormatException ex) { throw new ApiException(400, "INVALID_REQUEST", "Invalid If-Match revision"); }
        return value;
    }
    public static int page(String value) { return positive(value, 1, Integer.MAX_VALUE); }
    public static int pageSize(String value) { return positive(value, 20, 100); }
    private static int positive(String value, int fallback, int max) {
        if (value == null) { return fallback; }
        try {
            if (!value.matches("[0-9]+")) { throw new NumberFormatException(); }
            int result = Integer.parseInt(value);
            if (result < 1 || result > max) { throw new NumberFormatException(); }
            return result;
        } catch (NumberFormatException ex) {
            throw new ApiException(400, "INVALID_REQUEST", "Invalid pagination parameter");
        }
    }
}
