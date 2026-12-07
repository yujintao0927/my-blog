package com.myblog.media;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import java.util.regex.Pattern;

/** Stable media IDs only; never interprets user supplied filesystem paths. */
public final class MediaReferences {
    private static final Pattern INLINE = Pattern.compile("media:([A-Za-z0-9_-]+)");
    private MediaReferences() {}
    public static Set<String> collect(JsonNode node) {
        Set<String> ids = new LinkedHashSet<>();
        if (node == null || !node.isObject()) return ids;
        if (node.path("coverMediaId").isTextual() && !node.path("coverMediaId").asText().isBlank()) ids.add(node.path("coverMediaId").asText());
        visit(node.get("bodyMarkdown"), ids);
        visit(node.get("project"), ids);
        return ids;
    }
    private static void visit(JsonNode node, Set<String> ids) {
        if (node == null || node.isNull()) return;
        if (node.isTextual()) {
            var matcher = INLINE.matcher(node.asText());
            while (matcher.find()) ids.add(matcher.group(1));
        } else if (node.isObject()) {
            node.forEach(child -> visit(child, ids));
        } else if (node.isArray()) node.forEach(v -> visit(v, ids));
    }
}
