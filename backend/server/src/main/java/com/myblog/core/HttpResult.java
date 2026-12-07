package com.myblog.core;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Map;
public record HttpResult(int status, ObjectNode body, Map<String, String> headers) {
    public HttpResult { headers = headers == null ? Map.of() : Map.copyOf(headers); }
    public static HttpResult ok(ObjectNode body) { return new HttpResult(200, body, Map.of()); }
}
