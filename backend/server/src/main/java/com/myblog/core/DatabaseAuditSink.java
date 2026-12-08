package com.myblog.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
public class DatabaseAuditSink implements AuditSink {
    private final DocumentStore store;
    private final Clock clock;
    private static final Set<String> ENUMS = Set.of("status", "previousStatus", "type", "accessMode");
    private static final Set<String> VALUES = Set.of("draft", "published", "withdrawn", "trashed", "pending", "running", "succeeded", "failed", "cancelled", "needs_confirmation", "article", "note", "project", "public", "password");
    private static final Set<String> IDS = Set.of("versionId", "mediaId", "operationId", "sourceVersionId");
    public DatabaseAuditSink(DocumentStore store, Clock clock) { this.store = store; this.clock = clock; }
    public void record(String action, String targetId, String result, ObjectNode details) {
        ObjectNode safe = Jsons.object();
        if (details != null) details.fields().forEachRemaining(entry -> {
            String key = entry.getKey(); JsonNode value = entry.getValue();
            if (ENUMS.contains(key) && value.isTextual() && VALUES.contains(value.asText())) safe.set(key, value);
            if (IDS.contains(key) && value.isTextual() && value.asText().matches("[A-Za-z0-9_-]{1,128}")) safe.set(key, value);
            if (key.equals("count") && value.isIntegralNumber() && value.asLong() >= 0) safe.set(key, value);
            if (key.equals("credentialsRevoked") && value.isBoolean()) safe.set(key, value);
        });
        if (!action.matches("[A-Za-z0-9_.:-]{1,64}") || !Set.of("succeeded", "failed", "success", "failure").contains(result)) {
            throw new IllegalArgumentException("Invalid audit classification");
        }
        ObjectNode data = Jsons.object().put("action", action).put("result", result).put("occurredAt", clock.instant().toString());
        if (targetId != null && targetId.matches("[A-Za-z0-9_-]{1,128}")) data.put("targetId", targetId);
        data.set("safeDetails", safe);
        store.create("audit", Jsons.id("a_"), data);
    }
}
