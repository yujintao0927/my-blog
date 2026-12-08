package com.myblog.core;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import org.springframework.dao.DataAccessException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

@Component
@RestControllerAdvice
public class ApiErrors {
    private final ObjectMapper mapper;
    public ApiErrors(ObjectMapper mapper) { this.mapper = mapper; }
    public ObjectNode envelope(ApiException ex) {
        ObjectNode result = Jsons.object();
        result.putObject("error").put("code", ex.getCode()).put("message", ex.getMessage())
                .put("requestId", Jsons.id("req_")).set("fields", ex.getFields());
        return result;
    }
    public void write(HttpServletResponse response, ApiException ex) throws IOException {
        response.setStatus(ex.getStatus());
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        if (ex instanceof RateLimitException rate) { response.setHeader("Retry-After", Long.toString(rate.retryAfter())); }
        mapper.writeValue(response.getOutputStream(), envelope(ex));
    }
    @ExceptionHandler(ApiException.class)
    ResponseEntity<ObjectNode> api(ApiException ex) {
        var builder = ResponseEntity.status(ex.getStatus());
        if (ex instanceof RateLimitException rate) { builder.header("Retry-After", Long.toString(rate.retryAfter())); }
        return builder.body(envelope(ex));
    }
    @ExceptionHandler({HttpMessageNotReadableException.class, MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class,
            MissingServletRequestPartException.class, MultipartException.class})
    ResponseEntity<ObjectNode> invalid(Exception ex) { return api(new ApiException(400, "INVALID_REQUEST", "Invalid request")); }
    @ExceptionHandler(NoResourceFoundException.class)
    ResponseEntity<ObjectNode> notFound(Exception ex) { return api(new ApiException(404, "NOT_FOUND", "Resource not found")); }
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<ObjectNode> method(Exception ex) { return api(new ApiException(405, "METHOD_NOT_ALLOWED", "Method not allowed")); }
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ObjectNode> large(Exception ex) { return api(new ApiException(413, "FILE_TOO_LARGE", "Upload exceeds configured limit")); }
    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
    ResponseEntity<ObjectNode> unsupported(Exception ex) { return api(new ApiException(415, "UNSUPPORTED_MEDIA_TYPE", "Unsupported media type")); }
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<ObjectNode> unavailable(Exception ex) { return api(new ApiException(503, "TEMPORARILY_UNAVAILABLE", "Storage is temporarily unavailable")); }
    @ExceptionHandler(Exception.class)
    ResponseEntity<ObjectNode> unexpected(Exception ex) { return api(new ApiException(500, "INTERNAL_ERROR", "Request could not be completed")); }
}
