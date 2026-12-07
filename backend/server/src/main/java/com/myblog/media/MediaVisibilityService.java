package com.myblog.media;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.core.Document;
import com.myblog.security.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import java.util.*;

/** The single source for CURRENT exposure and file authorization, including variants. */
@Service
public class MediaVisibilityService {
    private final DocumentStore store;
    private final AuthService auth;
    private final ObjectProvider<ContentReader> reader;
    public MediaVisibilityService(DocumentStore store, AuthService auth, ObjectProvider<ContentReader> reader) {
        this.store = store; this.auth = auth; this.reader = reader;
    }
    public static ObjectNode reason(String role, String contentId) {
        ObjectNode result = Jsons.object().put("role", role);
        if (contentId != null) result.put("contentId", contentId);
        return result;
    }
    public Map<String, List<ObjectNode>> contentExposure(String id, ObjectNode version, String mode) {
        Map<String, List<ObjectNode>> result = new LinkedHashMap<>();
        String cover = version.path("coverMediaId").asText("");
        if (!cover.isBlank()) add(result, cover, "content_cover", id);
        if ("public".equals(mode)) for (String mediaId : MediaReferences.collect(version))
            if (!mediaId.equals(cover)) add(result, mediaId, "content_body", id);
        return result;
    }
    public Map<String, List<ObjectNode>> profileExposure(ObjectNode profile) {
        Map<String, List<ObjectNode>> result = new LinkedHashMap<>();
        if (profile.path("visibility").path("avatar").asBoolean(false))
            add(result, profile.path("fields").path("avatar").asText(""), "profile_avatar", null);
        if (profile.path("resume").path("downloadEnabled").asBoolean(false))
            add(result, profile.path("resume").path("mediaId").asText(""), "resume", null);
        return result;
    }
    public Map<String, List<ObjectNode>> siteExposure(ObjectNode site) {
        Map<String, List<ObjectNode>> result = new LinkedHashMap<>();
        add(result, site.path("iconMediaId").asText(""), "site_icon", null);
        add(result, site.path("shareImageMediaId").asText(""), "site_share", null);
        return result;
    }
    public Map<String, List<ObjectNode>> seriesExposure(ObjectNode series) {
        Map<String, List<ObjectNode>> result = new LinkedHashMap<>();
        if (series.path("visible").asBoolean(false)) add(result, series.path("coverMediaId").asText(""), "series_cover", null);
        return result;
    }
    public List<ObjectNode> publicReasons(String mediaId) {
        List<ObjectNode> reasons = new ArrayList<>();
        for (Document d : store.list("content")) {
            if (!"published".equals(d.data().path("status").asText()) || !d.data().path("liveVersion").isObject()) continue;
            reasons.addAll(contentExposure(d.id(), (ObjectNode) d.data().path("liveVersion"), d.data().path("accessMode").asText()).getOrDefault(mediaId, List.of()));
        }
        for (Document d : store.list("series")) reasons.addAll(seriesExposure(d.data()).getOrDefault(mediaId, List.of()));
        store.find("profile", "main").ifPresent(d -> reasons.addAll(profileExposure(d.data()).getOrDefault(mediaId, List.of())));
        store.find("site", "main").ifPresent(d -> reasons.addAll(siteExposure(d.data()).getOrDefault(mediaId, List.of())));
        return reasons;
    }
    public boolean canRead(String id, String context, HttpServletRequest request) {
        if (auth.isAdmin(request) || !publicReasons(id).isEmpty()) return true;
        ContentReader content = reader.getIfAvailable();
        // A supplied context narrows the check; it never establishes a reference or grants access.
        for (Document d : store.list("content")) {
            if (context != null && !context.equals(d.id())) continue;
            if (!"published".equals(d.data().path("status").asText()) || !d.data().path("liveVersion").isObject()) continue;
            if (MediaReferences.collect(d.data().path("liveVersion")).contains(id)) {
                if (content == null) throw new ApiException(503, "CONTENT_UNAVAILABLE", "Content reader is unavailable");
                if (content.canRead(d, request)) return true;
            }
        }
        return false;
    }
    public List<ObjectNode> references(String id) {
        List<ObjectNode> result = new ArrayList<>();
        for (Document d : store.list("content")) {
            for (String version : List.of("workingCopy", "liveVersion")) {
                JsonNode node = d.data().path(version);
                if (MediaReferences.collect(node).contains(id)) result.add(reference(d.id(), version, node.path("coverMediaId").asText().equals(id) ? "content_cover" : "content_body"));
            }
        }
        for (String kind : List.of("content-version")) {
            for (Document d : store.list(kind)) if (MediaReferences.collect(d.data().path("snapshot")).contains(id)) {
                ObjectNode ref = reference(d.data().path("contentId").asText(""), "history", "content_body");
                ref.put("historyId", d.id()); result.add(ref);
            }
        }
        for (Document d : store.list("series")) if (id.equals(d.data().path("coverMediaId").asText())) result.add(Jsons.object().put("seriesId", d.id()).put("role", "series_cover"));
        store.find("profile", "main").ifPresent(d -> {
            if (id.equals(d.data().path("fields").path("avatar").asText())) result.add(reason("profile_avatar", null));
            if (id.equals(d.data().path("resume").path("mediaId").asText())) result.add(reason("resume", null));
        });
        store.find("site", "main").ifPresent(d -> {
            if (id.equals(d.data().path("iconMediaId").asText())) result.add(reason("site_icon", null));
            if (id.equals(d.data().path("shareImageMediaId").asText())) result.add(reason("site_share", null));
        });
        return result;
    }
    private ObjectNode reference(String id, String version, String role) {
        return Jsons.object().put("contentId", id).put("versionKind", version).put("role", role);
    }
    private void add(Map<String, List<ObjectNode>> map, String id, String role, String contentId) {
        if (!id.isBlank()) map.computeIfAbsent(id, key -> new ArrayList<>()).add(reason(role, contentId));
    }
}
