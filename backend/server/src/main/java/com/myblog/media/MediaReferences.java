package com.myblog.media;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import java.util.regex.Pattern;

/** Stable media IDs only; never interprets user supplied filesystem paths. */
public final class MediaReferences {
    private static final Pattern INLINE = Pattern.compile("media:(m_[A-Za-z0-9_-]+)");
    private MediaReferences() {}
    public static Set<String> collect(JsonNode node) {
        Set<String> ids = new LinkedHashSet<>();
        visit(node, ids);
        return ids;
    }
    private static void visit(JsonNode node, Set<String> ids) {
        if (node == null || node.isNull()) return;
        if (node.isTextual()) {
            var matcher = INLINE.matcher(node.asText());
            while (matcher.find()) ids.add(matcher.group(1));
        } else if (node.isObject()) {
            node.fields().forEachRemaining(e -> {
                if ((e.getKey().endsWith("MediaId") || e.getKey().equals("mediaId")) && e.getValue().isTextual() && !e.getValue().asText().isBlank()) ids.add(e.getValue().asText());
                else if (e.getKey().equals("mediaIds") && e.getValue().isArray()) e.getValue().forEach(v -> { if (v.isTextual()) ids.add(v.asText()); });
                visit(e.getValue(), ids);
            });
        } else if (node.isArray()) node.forEach(v -> visit(v, ids));
    }
}
