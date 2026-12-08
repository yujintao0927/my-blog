package com.myblog.organization;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.core.Document;
import com.myblog.media.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service
public class OrganizationService {
    private final DocumentStore store;
    private final MediaService media;
    private final MediaVisibilityService visibility;
    private final ObjectProvider<ContentReader> readers;
    private final AuditSink audit;
    public OrganizationService(DocumentStore store, MediaService media, MediaVisibilityService visibility, ObjectProvider<ContentReader> readers, AuditSink audit) {
        this.store = store; this.media = media; this.visibility = visibility; this.readers = readers; this.audit = audit;
    }
    public Document require(String kind, String id) { return store.find(kind, id).orElseThrow(() -> new ApiException(404, "NOT_FOUND", "Resource not found")); }
    private Document collection(String kind) { String id = kind.equals("category") ? "categories" : kind.equals("tag") ? "tags" : "series"; return store.find("collection", id).orElseGet(() -> store.create("collection", id, Jsons.object())); }
    private Document lockCollection(String kind) { Document d = collection(kind); return store.lock("collection", d.id()); }
    private void advance(Document collection) { store.update("collection", collection.id(), collection.revision(), collection.data()); }
    public ObjectNode taxonomy(String kind, boolean admin) {
        ObjectNode result = Jsons.object(); var items = result.putArray("items");
        for (Document d : store.list(kind)) {
            if (!admin && references(kind, d.id(), true) == 0) continue;
            ObjectNode item = Jsons.object().put("id", d.id()).put("name", d.data().path("name").asText()).put("slug", d.data().path("slug").asText());
            if (admin) item.put("revision", d.revision()).put("referenceCount", references(kind, d.id(), false));
            items.add(item);
        }
        if (admin) result.put("revision", collection(kind).revision()); return result;
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public ObjectNode createTaxonomy(String kind, ObjectNode input) {
        allowed(input, Set.of("name", "slug")); Document collection = lockCollection(kind);
        String id = Jsons.id(kind.equals("category") ? "cat_" : "tag_");
        ObjectNode data = Jsons.object().put("name", text(input, "name", 120, true)).put("slug", input.has("slug") ? slug(input.get("slug")) : id.replace('_', '-'));
        unique(kind, id, data);
        Document result = store.create(kind, id, data); advance(collection);
        audit.record("organization." + kind + ".create", id, "succeeded", Jsons.object());
        return Responses.resource(result).put("collectionRevision", require("collection", collection.id()).revision());
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public ObjectNode updateTaxonomy(String kind, String id, String revision, ObjectNode input) {
        allowed(input, Set.of("name", "slug")); Document collection = lockCollection(kind); Document doc = store.lock(kind, id);
        ObjectNode data = doc.data().deepCopy();
        if (input.has("name")) data.put("name", text(input, "name", 120, true));
        if (input.has("slug")) data.put("slug", slug(input.get("slug")));
        unique(kind, id, data); Document updated = store.update(kind, id, revision, data); advance(collection); audit.record("organization." + kind + ".update", id, "succeeded", Jsons.object()); return Responses.resource(updated);
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public void deleteTaxonomy(String kind, String id, String revision) {
        Document collection = lockCollection(kind); Document doc = store.lock(kind, id); checkRevision(doc, revision);
        if (references(kind, id, false) > 0) throw new ApiException(409, "IN_USE", "Remove content references before deleting this resource");
        store.delete(kind, id, revision); advance(collection); audit.record("organization." + kind + ".delete", id, "succeeded", Jsons.object());
    }
    private int references(String kind, String id, boolean liveOnly) {
        int count = 0;
        for (Document d : store.list("content")) {
            if (liveOnly && !d.data().path("status").asText().equals("published")) continue;
            boolean found = uses(kind, id, d.data().path("liveVersion"));
            if (!liveOnly) found |= uses(kind, id, d.data().path("workingCopy"));
            if (found) count++;
        }
        return count;
    }
    private boolean uses(String kind, String id, JsonNode version) {
        if (kind.equals("category")) return id.equals(version.path("categoryId").asText());
        for (JsonNode tag : version.path("tagIds")) if (id.equals(tag.asText())) return true;
        return false;
    }
    public ObjectNode curation() {
        return Responses.resource(store.find("curation", "main").orElseGet(() -> {
            ObjectNode data = Jsons.object(); data.putArray("featuredIds"); ObjectNode pinned = data.putObject("pinnedByType");
            for (String type : List.of("article", "note", "project")) pinned.putArray(type);
            return store.create("curation", "main", data);
        }));
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public ObjectNode updateCuration(String revision, ObjectNode input) {
        allowed(input, Set.of("featuredIds", "pinnedByType")); curation(); store.lock("curation", "main");
        validateContentIds(input.path("featuredIds"), null);
        if (!input.path("pinnedByType").isObject()) throw invalid("pinnedByType must contain the three content types");
        allowed((ObjectNode) input.path("pinnedByType"), Set.of("article", "note", "project"));
        for (String type : List.of("article", "note", "project")) validateContentIds(input.path("pinnedByType").path(type), type);
        ObjectNode result = Responses.resource(store.update("curation", "main", revision, input.deepCopy())); audit.record("curation.update", "main", "succeeded", Jsons.object()); return result;
    }
    public List<String> validateContentIds(JsonNode ids, String type) {
        List<String> result = ids(ids);
        for (String id : result) {
            Document d = store.find("content", id).orElseThrow(() -> invalid("Referenced content does not exist"));
            if ("trashed".equals(d.data().path("status").asText()) || (type != null && !type.equals(d.data().path("type").asText()))) throw invalid("Invalid content member or type");
        }
        return result;
    }
    public ObjectNode seriesList(boolean admin, int page, int size) {
        List<ObjectNode> rows = store.list("series").stream().filter(d -> admin || d.data().path("visible").asBoolean(false)).map(d -> admin ? adminSeries(d.id()) : publicSeriesMetadata(d)).toList();
        ObjectNode result = Responses.page(slice(rows, page, size), page, size, rows.size());
        if (admin) ((ObjectNode) result.path("data")).put("revision", collection("series").revision()); return result;
    }
    public ObjectNode adminSeries(String id) {
        Document d = require("series", id); ObjectNode result = Responses.resource(d); var members = result.putArray("members");
        if (d.data().hasNonNull("coverMediaId")) result.set("cover", media.publicMedia(d.data().path("coverMediaId").asText()));
        for (JsonNode member : d.data().path("contentIds")) store.find("content", member.asText()).ifPresent(content -> members.addObject().put("contentId", content.id()).put("type", content.data().path("type").asText()).put("status", content.data().path("status").asText()));
        return result;
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public ObjectNode createSeries(ObjectNode input) {
        Document collection = lockCollection("series"); String id = Jsons.id("s_");
        ObjectNode data = Jsons.object().put("name", "").put("slug", id.replace('_', '-')).put("intro", "").put("visible", false); data.putArray("contentIds");
        applySeries(data, input); unique("series", id, data);
        Map<String,List<ObjectNode>> exposure = visibility.seriesExposure(data); media.preflight(exposure, confirmations(input), exposure.keySet());
        store.create("series", id, data); media.recordPublicExposure(exposure.keySet()); advance(collection); audit.record("series.create", id, "succeeded", Jsons.object()); return adminSeries(id);
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public ObjectNode updateSeries(String id, String revision, ObjectNode input) {
        Document collection = lockCollection("series"); Document doc = store.lock("series", id); checkRevision(doc, revision);
        ObjectNode data = doc.data().deepCopy(); applySeries(data, input); unique("series", id, data);
        Map<String,List<ObjectNode>> exposure = visibility.seriesExposure(data);
        Set<String> newlyExposed = new HashSet<>(exposure.keySet()); newlyExposed.removeAll(visibility.seriesExposure(doc.data()).keySet());
        media.preflight(exposure, confirmations(input), newlyExposed);
        store.update("series", id, revision, data); media.recordPublicExposure(exposure.keySet()); advance(collection); audit.record("series.update", id, "succeeded", Jsons.object()); return adminSeries(id);
    }
    private void applySeries(ObjectNode data, ObjectNode input) {
        allowed(input, Set.of("name", "slug", "coverMediaId", "intro", "visible", "confirmPublicMediaIds"));
        if (input.has("name")) data.put("name", text(input, "name", 120, true));
        if (data.path("name").asText().isBlank()) throw invalid("Series name is required");
        if (input.has("slug")) data.put("slug", slug(input.get("slug")));
        if (input.has("intro")) data.put("intro", text(input, "intro", 4000, false));
        if (input.has("visible")) { if (!input.get("visible").isBoolean()) throw invalid("visible must be boolean"); data.set("visible", input.get("visible")); }
        if (input.has("coverMediaId")) { if (input.get("coverMediaId").isNull()) data.remove("coverMediaId"); else { String id = text(input, "coverMediaId", 100, true); media.requireReady(Set.of(id)); if (!media.require(id).data().path("mime").asText().startsWith("image/")) throw invalid("Cover must be an image"); data.put("coverMediaId", id); } }
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public ObjectNode members(String id, String revision, ObjectNode input) {
        allowed(input, Set.of("contentIds")); Document collection = lockCollection("series"); Document doc = store.lock("series", id);
        List<String> ids = validateContentIds(input.path("contentIds"), null); ObjectNode data = doc.data().deepCopy(); var array = data.putArray("contentIds"); ids.forEach(array::add);
        store.update("series", id, revision, data); advance(collection); audit.record("series.members", id, "succeeded", Jsons.object().put("count", ids.size())); return adminSeries(id);
    }
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED) public void deleteSeries(String id, String revision) { Document collection = lockCollection("series"); store.lock("series", id); store.delete("series", id, revision); advance(collection); audit.record("series.delete", id, "succeeded", Jsons.object()); }
    public ObjectNode publicSeries(String id, int page, int size, HttpServletRequest request) {
        Document doc = require("series", id);
        if (!doc.data().path("visible").asBoolean(false)) throw new ApiException(404, "NOT_FOUND", "Series not found");
        List<ObjectNode> cards = cards(doc.data().path("contentIds"), request);
        ObjectNode result = Responses.page(slice(cards, page, size), page, size, cards.size());
        ((ObjectNode) result.path("data")).setAll(publicSeriesMetadata(doc)); return result;
    }
    private ObjectNode publicSeriesMetadata(Document doc) {
        ObjectNode result = Jsons.object().put("id", doc.id()).put("name", doc.data().path("name").asText()).put("slug", doc.data().path("slug").asText()).put("intro", doc.data().path("intro").asText());
        String cover = doc.data().path("coverMediaId").asText(""); if (!cover.isBlank()) result.set("cover", media.publicMedia(cover)); return result;
    }
    public List<ObjectNode> cards(JsonNode ids, HttpServletRequest request) {
        List<ObjectNode> result = new ArrayList<>();
        for (JsonNode id : ids) store.find("content", id.asText()).filter(d -> "published".equals(d.data().path("status").asText()) && d.data().path("liveVersion").isObject()).ifPresent(d -> {
            ContentReader reader = readers.getIfAvailable();
            if (reader == null) throw new ApiException(503, "CONTENT_UNAVAILABLE", "Content reader is unavailable");
            result.add(reader.publicCard(d, request));
        });
        return result;
    }
    private void unique(String kind, String id, ObjectNode data) {
        for (Document d : store.list(kind)) if (!id.equals(d.id()) && (d.data().path("name").asText().equalsIgnoreCase(data.path("name").asText()) || d.data().path("slug").asText().equalsIgnoreCase(data.path("slug").asText()))) throw new ApiException(409, "DUPLICATE", "Name or slug already exists");
    }
    public static List<String> ids(JsonNode input) {
        if (!input.isArray() || input.size() > 1000) throw invalid("Expected an ordered ID array of at most 1000 items");
        List<String> result = new ArrayList<>(); Set<String> seen = new HashSet<>();
        for (JsonNode id : input) { if (!id.isTextual() || id.asText().isBlank() || !seen.add(id.asText())) throw invalid("IDs must be nonempty and unique"); result.add(id.asText()); }
        return result;
    }
    public static Set<String> confirmations(ObjectNode input) {
        if (!input.has("confirmPublicMediaIds")) return Set.of();
        try { return new LinkedHashSet<>(ids(input.get("confirmPublicMediaIds"))); }
        catch (ApiException error) { throw new ApiException(400, "INVALID_REQUEST", "confirmPublicMediaIds must be an array of unique media IDs"); }
    }
    public static void allowed(ObjectNode node, Set<String> fields) { node.fieldNames().forEachRemaining(f -> { if (!fields.contains(f)) throw invalid("Unknown field: " + f); }); }
    public static String text(ObjectNode input, String field, int max, boolean required) {
        JsonNode value = input.path(field); if (!value.isTextual() || value.asText().length() > max || (required && value.asText().isBlank())) throw invalid("Invalid " + field); return value.asText().trim();
    }
    private static String slug(JsonNode value) { if (!value.isTextual() || value.asText().length() > 120 || !value.asText().matches("[a-z0-9]+(?:-[a-z0-9]+)*")) throw invalid("Invalid slug"); return value.asText(); }
    private static void checkRevision(Document doc, String revision) { if (revision == null || revision.isBlank()) throw new ApiException(428, "REVISION_REQUIRED", "If-Match is required"); if (!doc.revision().equals(revision)) throw new ApiException(409, "VERSION_CONFLICT", "Resource changed"); }
    private static List<ObjectNode> slice(List<ObjectNode> items, int page, int size) { return items.subList((int) Math.min((page - 1L) * size, items.size()), (int) Math.min((long) page * size, items.size())); }
    public static ApiException invalid(String message) { return new ApiException(422, "VALIDATION_FAILED", message); }
}
