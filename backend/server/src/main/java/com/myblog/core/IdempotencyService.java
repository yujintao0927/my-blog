package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.function.Supplier;

public interface IdempotencyService {
    ObjectNode execute(HttpServletRequest request, ObjectNode payload, Supplier<ObjectNode> action);
    HttpResult executeResponse(HttpServletRequest request, ObjectNode payload, Supplier<HttpResult> action);
}
