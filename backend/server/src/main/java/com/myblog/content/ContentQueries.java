package com.myblog.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.time.ZoneId;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import static com.myblog.content.ContentService.*;

@Service
public class ContentQueries {
    private final DocumentStore store;
    private final ContentService content;
    private final String origin;
    private final Path uploads;
    public ContentQueries(DocumentStore store, ContentService content, @Value("${blog.public-origin:http://127.0.0.1:8080}") String origin,
                          @Value("${blog.data-dir:${BLOG_DATA_DIR:./data}}") String dataDir) {
        this.store = store; this.content = content; this.origin = origin;
        this.uploads = Path.of(dataDir).toAbsolutePath().normalize().resolve("uploads");
    }

    public ObjectNode list(HttpServletRequest request, boolean admin, boolean trash) {
        String type = parameter(request, "type", Set.of("article", "note", "project"));
        String status = parameter(request, "status", Set.of("draft", "published", "withdrawn"));
        String scheduleStatus = parameter(request, "scheduleStatus", Set.of("pending", "needs_confirmation", "running", "succeeded", "failed", "cancelled"));
        String sort = parameter(request, "sort", Set.of("publishedAtDesc", "featuredOrder", "pinnedOrder"));
        Boolean featured = booleanParameter(request, "featured"), pinned = booleanParameter(request, "pinned");
        if ("pinnedOrder".equals(sort) && type == null || "featuredOrder".equals(sort) && !Boolean.TRUE.equals(featured) || pinned != null && type == null) throw bad("排序组合无效");
        String query = Optional.ofNullable(request.getParameter("q")).orElse("").strip().toLowerCase(Locale.ROOT);
        if (query.length() > 100) throw bad("关键词最多100字");
        String year = request.getParameter("year"); if (year != null && !year.matches("[0-9]{4}")) throw bad("年份无效");
        Set<String> tags = queryTags(request);
        String category = request.getParameter("categoryId");
        List<String> featuredIds = curationIds("featuredIds", null), pinnedIds = curationIds("pinnedByType", type);
        List<Document> selected = new ArrayList<>();
        for (Document doc : store.list("content")) {
            boolean isTrash = doc.data().path("status").asText().equals("trashed");
            if (trash != isTrash || !admin && !doc.data().path("status").asText().equals("published")) continue;
            if (type != null && !type.equals(doc.data().path("type").asText()) || status != null && !status.equals(doc.data().path("status").asText())) continue;
            if (scheduleStatus != null && !scheduleStatus.equals(doc.data().path("schedule").path("status").asText())) continue;
            JsonNode version = doc.data().path(admin ? "workingCopy" : "liveVersion");
            if (category != null && !category.equals(version.path("categoryId").asText()) || !ids(version.get("tagIds")).containsAll(tags)) continue;
            if (year != null && !year.equals(year(version.path("publishedAt").asText()))) continue;
            if (featured != null && featured != featuredIds.contains(doc.id()) || pinned != null && pinned != pinnedIds.contains(doc.id())) continue;
            if (!query.isEmpty() && !matches(doc, version, query)) continue;
            selected.add(doc);
        }
        Comparator<Document> order = Comparator.<Document, java.time.Instant>comparing(doc -> parseTime(doc.data().path(admin ? "workingCopy" : "liveVersion").path("publishedAt").asText(doc.data().path("createdAt").asText()))).reversed().thenComparing(Document::id);
        List<String> priority = "featuredOrder".equals(sort) ? featuredIds : ("pinnedOrder".equals(sort) || sort == null && type != null ? pinnedIds : List.of());
        if (!priority.isEmpty()) order = Comparator.<Document>comparingInt(doc -> { int index = priority.indexOf(doc.id()); return index < 0 ? Integer.MAX_VALUE : index; }).thenComparing(order);
        selected.sort(order);
        List<ObjectNode> items = selected.stream().map(doc -> admin ? adminSummary(doc, trash) : content.publicCard(doc, request)).toList();
        return page(items, request);
    }

    private ObjectNode adminSummary(Document doc, boolean trash) {
        ObjectNode out = Jsons.object().put("id", doc.id()).put("type", doc.data().path("type").asText()).put("revision", doc.revision()).put("title", doc.data().path("workingCopy").path("title").asText(doc.data().path("workingCopy").path("project").path("name").asText()));
        for (String field : trash ? List.of("deletedAt", "purgeAt") : List.of("status", "hasUnpublishedChanges", "readCount")) if (doc.data().has(field)) out.set(field, doc.data().get(field));
        if (!trash && doc.data().hasNonNull("schedule")) out.set("schedule", content.scheduleView(doc));
        return out;
    }

    public ObjectNode archives(HttpServletRequest request) {
        String type = parameter(request, "type", Set.of("article", "note", "project")); Map<String, Integer> counts = new TreeMap<>(Comparator.reverseOrder());
        for (Document doc : published()) if (type == null || type.equals(doc.data().path("type").asText())) counts.merge(year(doc.data().path("liveVersion").path("publishedAt").asText()), 1, Integer::sum);
        ObjectNode out = Jsons.object(); var items = out.putArray("items"); counts.forEach((year, count) -> items.addObject().put("year", Integer.parseInt(year)).put("count", count)); return Responses.data(out);
    }

    public ObjectNode schedules(HttpServletRequest request) {
        String status = parameter(request, "status", Set.of("pending", "needs_confirmation", "running", "succeeded", "failed", "cancelled"));
        List<ObjectNode> rows = store.list("content").stream().filter(doc -> doc.data().hasNonNull("schedule"))
            .filter(doc -> status == null || status.equals(doc.data().path("schedule").path("status").asText())).map(content::scheduleView).toList();
        return page(rows, request);
    }

    public ObjectNode versions(String id, HttpServletRequest request) {
        List<ObjectNode> rows = content.versions(id).stream().map(doc -> {
            ObjectNode out = Jsons.object().put("id", doc.id()).put("title", doc.data().path("snapshot").path("title").asText(doc.data().path("snapshot").path("project").path("name").asText()));
            for (String field : List.of("reason", "createdAt", "label")) if (doc.data().has(field)) out.set(field, doc.data().get(field)); return out;
        }).toList(); return page(rows, request);
    }

    public ObjectNode version(String id, String versionId) {
        Document row = content.version(id, versionId); ObjectNode out = Jsons.object().put("id", versionId);
        for (String field : List.of("createdAt", "reason", "snapshot")) out.set(field, row.data().path(field).deepCopy());
        var missing = out.putArray("missingMediaIds"); for (String media : content.references(object(row.data().get("snapshot")))) if (missingMedia(media)) missing.add(media);
        return out;
    }

    // Historical diagnostics only: never grants visibility or mutates media/files.
    private boolean missingMedia(String id) {
        Document media = store.find("media", id).orElse(null);
        if (media == null || !media.data().path("status").asText().equals("ready") || !id.matches("m_[A-Za-z0-9_-]+")) return true;
        Path directory = uploads.resolve(id); Set<String> names = new HashSet<>();
        try {
            if (Files.isSymbolicLink(directory) || !directory.toRealPath().startsWith(uploads.toRealPath())) return true;
            for (JsonNode variant : media.data().path("variants")) {
                String name = variant.path("name").asText();
                if (!Set.of("original", "display", "thumbnail").contains(name) || !names.add(name)) return true;
                Path file = directory.resolve(name);
                if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) != variant.path("size").asLong(-1)) return true;
            }
            Set<String> required = media.data().path("mime").asText().startsWith("image/") ? Set.of("original", "display", "thumbnail") : Set.of("original");
            return !names.containsAll(required);
        } catch (IOException | SecurityException ex) { return true; }
    }

    public ObjectNode navigation(String id, String seriesId, HttpServletRequest request) {
        Document doc = content.publishedContent(id); List<Document> ordered;
        if (seriesId != null) {
            Document series = store.find("series", seriesId).orElseThrow(() -> new ApiException(404, "NOT_FOUND", "专题不存在"));
            if (!series.data().path("visible").asBoolean()) throw new ApiException(404, "NOT_FOUND", "专题不存在");
            ordered = new ArrayList<>(); for (String member : ids(series.data().get("contentIds"))) store.find("content", member).filter(row -> row.data().path("status").asText().equals("published")).ifPresent(ordered::add);
        } else ordered = published().stream().filter(row -> row.data().path("type").equals(doc.data().path("type"))).sorted(Comparator.<Document, java.time.Instant>comparing(row -> parseTime(row.data().path("liveVersion").path("publishedAt").asText())).reversed().thenComparing(Document::id)).toList();
        int index = -1; for (int i = 0; i < ordered.size(); i++) if (ordered.get(i).id().equals(id)) index = i;
        if (index < 0) throw new ApiException(404, "NOT_FOUND", "内容不属于专题");
        ObjectNode out = Jsons.object(); if (seriesId != null) out.put("seriesId", seriesId);
        if (index > 0) out.set("previous", content.publicCard(ordered.get(index - 1), request));
        if (index + 1 < ordered.size()) out.set("next", content.publicCard(ordered.get(index + 1), request));
        Set<String> tags = ids(doc.data().path("liveVersion").get("tagIds")); var related = out.putArray("related");
        published().stream().filter(row -> !row.id().equals(id) && !Collections.disjoint(tags, ids(row.data().path("liveVersion").get("tagIds"))))
            .sorted(Comparator.comparing(Document::id)).limit(4).forEach(row -> related.add(content.publicCard(row, request)));
        return out;
    }

    public String rss(HttpServletRequest request) {
        StringBuilder xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?><rss version=\"2.0\"><channel>");
        ObjectNode site = store.find("site", "main").map(Document::data).orElseGet(Jsons::object);
        element(xml, "title", site.path("name").asText("My Blog")); element(xml, "link", origin); element(xml, "description", site.path("description").asText());
        published().stream().sorted(Comparator.<Document, java.time.Instant>comparing(doc -> parseTime(doc.data().path("liveVersion").path("publishedAt").asText())).reversed().thenComparing(Document::id)).limit(100).forEach(doc -> {
            ObjectNode card = content.publicCard(doc, null); xml.append("<item>"); element(xml, "title", card.path("title").asText(typeName(doc.data().path("type").asText())));
            String url = origin + card.path("url").asText(); element(xml, "link", url); element(xml, "guid", url);
            if (card.has("summary")) element(xml, "description", card.path("summary").asText());
            if (card.has("publishedAt")) element(xml, "pubDate", java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME.format(parseTime(card.path("publishedAt").asText()).atZone(ZoneId.of("GMT"))));
            xml.append("</item>");
        });
        return xml.append("</channel></rss>").toString();
    }

    public String sitemap() {
        StringBuilder xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
        for (Document doc : published()) { xml.append("<url>"); element(xml, "loc", origin + "/c/" + doc.data().path("slug").asText()); xml.append("</url>"); }
        return xml.append("</urlset>").toString();
    }

    public String metadataPage(String slug) {
        ObjectNode resolved = content.resolve(slug); ObjectNode card = content.publicCard(content.publishedContent(resolved.path("contentId").asText()), null);
        return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><title>" + escape(card.path("title").asText("内容")) + "</title><link rel=\"canonical\" href=\"" + escape(origin + resolved.path("canonicalUrl").asText()) + "\"></head><body><h1>" + escape(card.path("title").asText("内容")) + "</h1><p>" + escape(card.path("summary").asText()) + "</p></body></html>";
    }

    private List<Document> published() { return store.list("content").stream().filter(doc -> doc.data().path("status").asText().equals("published") && doc.data().hasNonNull("liveVersion")).toList(); }
    private List<String> curationIds(String field, String type) { JsonNode data = store.find("curation", "main").map(Document::data).orElseGet(Jsons::object).path(field); if (field.equals("pinnedByType")) data = data.path(type == null ? "" : type); return new ArrayList<>(ids(data)); }
    private boolean matches(Document doc, JsonNode version, String query) {
        String title = doc.data().path("type").asText().equals("project")
            ? version.path("project").path("name").asText(version.path("title").asText()) : version.path("title").asText();
        if (title.toLowerCase(Locale.ROOT).contains(query) || typeName(doc.data().path("type").asText()).contains(query)) return true;
        for (String tag : ids(version.get("tagIds"))) if (store.find("tag", tag).map(row -> row.data().path("name").asText().toLowerCase(Locale.ROOT).contains(query)).orElse(false)) return true;
        return false;
    }
    private static Set<String> queryTags(HttpServletRequest request) { String[] values = request.getParameterValues("tagIds"); if (values == null) return Set.of(); Set<String> result = new LinkedHashSet<>(); for (String value : values) { if (value.isBlank() || !result.add(value)) throw bad("标签筛选无效"); } return result; }
    private static String year(String time) { if (time == null || time.isBlank()) return ""; return Integer.toString(parseTime(time).atZone(ZoneId.of("Asia/Shanghai")).getYear()); }
    private static String parameter(HttpServletRequest request, String name, Set<String> valid) { String value = request.getParameter(name); if (value != null && !valid.contains(value)) throw bad("参数无效：" + name); return value; }
    private static Boolean booleanParameter(HttpServletRequest request, String name) { String value = request.getParameter(name); if (value == null) return null; if (!Set.of("true", "false").contains(value)) throw bad("布尔筛选无效"); return Boolean.valueOf(value); }
    private static ObjectNode page(List<ObjectNode> rows, HttpServletRequest request) { int page = Requests.page(request.getParameter("page")), size = Requests.pageSize(request.getParameter("pageSize")); int from = (int) Math.min(rows.size(), ((long) page - 1) * size); return Responses.page(rows.subList(from, Math.min(rows.size(), from + size)), page, size, rows.size()); }
    private static void element(StringBuilder xml, String tag, String text) { xml.append('<').append(tag).append('>').append(escape(text)).append("</").append(tag).append('>'); }
    public static String escape(String text) { return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;"); }
    private static ApiException bad(String message) { return new ApiException(400, "INVALID_REQUEST", message); }
}
