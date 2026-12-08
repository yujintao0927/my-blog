package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;

public interface AuditSink {
    void record(String action, String targetId, String result, ObjectNode safeDetails);
}
