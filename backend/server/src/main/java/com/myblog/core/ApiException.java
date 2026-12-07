package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;

public class ApiException extends RuntimeException {
    private final int status;
    private final String code;
    private final ObjectNode fields;

    public ApiException(int status, String code, String message) {
        this(status, code, message, Jsons.object());
    }

    public ApiException(int status, String code, String message, ObjectNode fields) {
        super(message);
        this.status = status;
        this.code = code;
        this.fields = fields == null ? Jsons.object() : fields.deepCopy();
    }

    public int getStatus() { return status; }
    public String getCode() { return code; }
    public ObjectNode getFields() { return fields.deepCopy(); }
    public ObjectNode fields() { return getFields(); }
}
