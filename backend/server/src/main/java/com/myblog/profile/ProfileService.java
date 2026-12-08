package com.myblog.profile;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.core.Document;
import com.myblog.media.*;
import com.myblog.organization.OrganizationService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.net.URI;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import static com.myblog.organization.OrganizationService.*;

@Service
public class ProfileService {
    private static final Set<String> FIELDS = Set.of("avatar", "nickname", "bio", "location", "contacts", "socialLinks");
    private final DocumentStore store;
    private final MediaService media;
    private final MediaVisibilityService visibility;
    private final OrganizationService organization;
    private final AuditSink audit;
    public ProfileService(DocumentStore store, MediaService media, MediaVisibilityService visibility, OrganizationService organization, AuditSink audit) {
        this.store = store; this.media = media; this.visibility = visibility; this.organization = organization; this.audit = audit;
    }
    public ObjectNode adminProfile() {
        return Responses.resource(store.find("profile", "main").orElseGet(() -> {
            ObjectNode data = Jsons.object(); ObjectNode fields = data.putObject("fields"); fields.putArray("contacts"); fields.putArray("socialLinks");
            ObjectNode visible = data.putObject("visibility"); FIELDS.forEach(f -> visible.put(f, false)); visible.put("experiences", false);
            data.putArray("experiences"); data.putObject("resume").put("downloadEnabled", false);
            return store.create("profile", "main", data);
        }));
    }
    @Transactional public ObjectNode updateProfile(String revision, ObjectNode patch) {
        allowed(patch, Set.of("fields", "visibility", "experiences", "resume", "confirmPublicMediaIds"));
        adminProfile(); Document doc = store.lock("profile", "main"); checkRevision(doc, revision); ObjectNode data = doc.data().deepCopy();
        if (patch.has("fields")) {
            ObjectNode fields = object(patch.get("fields"), "fields"); allowed(fields, FIELDS);
            ObjectNode target = (ObjectNode) data.path("fields");
            fields.fields().forEachRemaining(entry -> {
                String key = entry.getKey(); JsonNode value = entry.getValue();
                if (value.isNull()) { target.remove(key); return; }
                if (key.equals("avatar")) image(value);
                else if (key.equals("contacts") || key.equals("socialLinks")) contacts(value, key.equals("socialLinks"));
                else if (!value.isTextual() || value.asText().length() > (key.equals("bio") ? 4000 : 200)) throw invalid("Invalid profile " + key);
                target.set(key, value.deepCopy());
            });
        }
        if (patch.has("visibility")) {
            ObjectNode input = object(patch.get("visibility"), "visibility"); Set<String> valid = new HashSet<>(FIELDS); valid.add("experiences"); allowed(input, valid);
            input.fields().forEachRemaining(e -> { bool(e.getValue(), "visibility"); ((ObjectNode) data.path("visibility")).set(e.getKey(), e.getValue()); });
        }
        if (patch.has("experiences")) { experiences(patch.get("experiences")); data.set("experiences", patch.get("experiences").deepCopy()); }
        if (patch.has("resume")) {
            ObjectNode input = object(patch.get("resume"), "resume"); allowed(input, Set.of("mediaId", "downloadEnabled")); ObjectNode resume = (ObjectNode) data.path("resume");
            if (input.has("mediaId")) {
                JsonNode id = input.get("mediaId");
                if (id.isNull()) resume.remove("mediaId");
                else {
                    if (!id.isTextual()) throw invalid("resume.mediaId must be a media ID"); media.requireReady(Set.of(id.asText()));
                    if (!media.require(id.asText()).data().path("mime").asText().equals("application/pdf")) throw invalid("Resume must be a PDF"); resume.set("mediaId", id);
                }
            }
            if (input.has("downloadEnabled")) { bool(input.get("downloadEnabled"), "downloadEnabled"); resume.set("downloadEnabled", input.get("downloadEnabled")); }
            if (resume.path("downloadEnabled").asBoolean() && !resume.hasNonNull("mediaId")) throw invalid("An enabled resume requires a PDF");
        }
        Map<String,List<ObjectNode>> exposure = visibility.profileExposure(data); media.preflight(exposure, confirmations(patch));
        store.update("profile", "main", revision, data); media.recordPublicExposure(exposure.keySet()); audit.record("profile.update", "main", "succeeded", Jsons.object()); return adminProfile();
    }
    public ObjectNode publicProfile() {
        ObjectNode source = store.find("profile", "main").map(Document::data).orElseGet(Jsons::object); ObjectNode result = Jsons.object();
        JsonNode fields = source.path("fields"), visible = source.path("visibility");
        for (String key : FIELDS) {
            if (!visible.path(key).asBoolean(false) || !fields.hasNonNull(key)) continue;
            if (key.equals("avatar")) result.set("avatar", media.publicMedia(fields.path(key).asText()));
            else if (key.equals("contacts") || key.equals("socialLinks")) {
                var list = result.putArray(key);
                for (JsonNode item : fields.path(key)) if (item.path("visible").asBoolean(false)) list.addObject().put("label", item.path("label").asText()).put("value", item.path("value").asText());
            } else result.set(key, fields.get(key).deepCopy());
        }
        var experiences = result.putArray("experiences");
        if (visible.path("experiences").asBoolean(false)) for (JsonNode item : source.path("experiences")) if (item.path("visible").asBoolean(false)) { ObjectNode row = ((ObjectNode) item).deepCopy(); row.remove("visible"); experiences.add(row); }
        boolean enabled = source.path("resume").path("downloadEnabled").asBoolean(false) && source.path("resume").hasNonNull("mediaId");
        result.put("resumeDownloadEnabled", enabled); if (enabled) result.put("resumeDownloadUrl", "/api/v1/resume/download"); return result;
    }
    public MediaService.FileData resume(HttpServletRequest request) {
        Document doc = store.find("profile", "main").orElseThrow(() -> new ApiException(404, "NOT_FOUND", "Resume is unavailable")); JsonNode resume = doc.data().path("resume");
        if (!resume.path("downloadEnabled").asBoolean(false) || !resume.hasNonNull("mediaId")) throw new ApiException(404, "NOT_FOUND", "Resume is unavailable");
        return media.file(resume.path("mediaId").asText(), "original", null, request);
    }
    public ObjectNode adminSite() {
        return Responses.resource(store.find("site", "main").orElseGet(() -> {
            ObjectNode data = Jsons.object().put("name", "").put("description", "").put("showReadCount", false).put("timeZone", "Asia/Shanghai");
            data.putArray("navigation"); data.putArray("homeSections"); return store.create("site", "main", data);
        }));
    }
    @Transactional public ObjectNode updateSite(String revision, ObjectNode patch) {
        allowed(patch, Set.of("name", "description", "iconMediaId", "shareImageMediaId", "navigation", "homeSections", "showReadCount", "timeZone", "confirmPublicMediaIds"));
        adminSite(); Document doc = store.lock("site", "main"); checkRevision(doc, revision); ObjectNode data = doc.data().deepCopy();
        for (String field : List.of("name", "description")) if (patch.has(field)) data.put(field, text(patch, field, field.equals("name") ? 200 : 4000, false));
        for (String field : List.of("iconMediaId", "shareImageMediaId")) if (patch.has(field)) { if (patch.get(field).isNull()) data.remove(field); else { image(patch.get(field)); data.set(field, patch.get(field)); } }
        if (patch.has("showReadCount")) { bool(patch.get("showReadCount"), "showReadCount"); data.set("showReadCount", patch.get("showReadCount")); }
        if (patch.has("timeZone")) { if (!patch.path("timeZone").asText().equals("Asia/Shanghai")) throw invalid("The initial site time zone is Asia/Shanghai"); data.put("timeZone", "Asia/Shanghai"); }
        if (patch.has("navigation")) {
            JsonNode nav = patch.get("navigation"); if (!nav.isArray() || nav.size() > 50) throw invalid("Invalid navigation");
            for (JsonNode row : nav) { ObjectNode item = object(row, "navigation item"); allowed(item, Set.of("label", "url")); text(item, "label", 120, true); safeLink(text(item, "url", 2000, true), true); }
            data.set("navigation", nav.deepCopy());
        }
        if (patch.has("homeSections")) {
            JsonNode sections = patch.get("homeSections"); if (!sections.isArray() || sections.size() > 4) throw invalid("Invalid homeSections"); Set<String> seen = new HashSet<>();
            for (JsonNode row : sections) {
                ObjectNode section = object(row, "home section"); allowed(section, Set.of("id", "enabled", "contentIds"));
                String id = text(section, "id", 30, true); if (!Set.of("articles", "notes", "projects", "featured").contains(id) || !seen.add(id)) throw invalid("Unknown or duplicate home section"); bool(section.path("enabled"), "enabled");
                if (id.equals("featured")) { if (!ids(section.path("contentIds")).isEmpty()) throw invalid("Featured order is maintained only in curation; use an empty contentIds array"); }
                else organization.validateContentIds(section.path("contentIds"), switch (id) { case "articles" -> "article"; case "notes" -> "note"; default -> "project"; });
            }
            data.set("homeSections", sections.deepCopy());
        }
        Map<String,List<ObjectNode>> exposure = visibility.siteExposure(data); media.preflight(exposure, confirmations(patch));
        store.update("site", "main", revision, data); media.recordPublicExposure(exposure.keySet()); audit.record("site.update", "main", "succeeded", Jsons.object()); return adminSite();
    }
    public ObjectNode publicSite(HttpServletRequest request) {
        ObjectNode source = store.find("site", "main").map(Document::data).orElseGet(Jsons::object);
        ObjectNode result = Jsons.object().put("name", source.path("name").asText("")).put("description", source.path("description").asText("")).put("showReadCount", source.path("showReadCount").asBoolean(false));
        result.set("navigation", source.has("navigation") ? source.path("navigation").deepCopy() : Jsons.object().putArray("unused"));
        for (String field : List.of("iconMediaId", "shareImageMediaId")) if (source.hasNonNull(field)) result.set(field.equals("iconMediaId") ? "icon" : "shareImage", media.publicMedia(source.path(field).asText()));
        var sections = result.putArray("homeSections");
        for (JsonNode section : source.path("homeSections")) {
            ObjectNode row = sections.addObject().put("id", section.path("id").asText()).put("enabled", section.path("enabled").asBoolean(false)); var items = row.putArray("items");
            if (row.path("enabled").asBoolean()) {
                JsonNode contentIds = section.path("id").asText().equals("featured") ? store.find("curation", "main").map(d -> d.data().path("featuredIds")).orElse(section.path("contentIds")) : section.path("contentIds");
                organization.cards(contentIds, request).forEach(items::add);
            }
        }
        return result;
    }
    private void image(JsonNode id) { if (!id.isTextual() || id.asText().isBlank()) throw invalid("Expected an image media ID"); media.requireReady(Set.of(id.asText())); if (!media.require(id.asText()).data().path("mime").asText().startsWith("image/")) throw invalid("Media must be an image"); }
    private void contacts(JsonNode items, boolean links) {
        if (!items.isArray() || items.size() > 50) throw invalid("Invalid contact array");
        for (JsonNode value : items) { ObjectNode item = object(value, "contact"); allowed(item, Set.of("label", "value", "visible")); text(item, "label", 120, true); String content = text(item, "value", 2000, true); bool(item.path("visible"), "visible"); if (links) safeLink(content, false); else if (content.matches("(?is)\\s*(javascript|data|vbscript):.*")) throw invalid("Unsafe contact value"); }
    }
    private void experiences(JsonNode rows) {
        if (!rows.isArray() || rows.size() > 200) throw invalid("Invalid experiences");
        for (JsonNode row : rows) {
            ObjectNode item = object(row, "experience"); allowed(item, Set.of("type", "startDate", "endDate", "organization", "description", "visible"));
            if (!Set.of("education", "internship", "work").contains(item.path("type").asText())) throw invalid("Invalid experience type"); bool(item.path("visible"), "visible");
            for (String field : List.of("organization", "description")) if (item.has(field)) text(item, field, field.equals("description") ? 4000 : 200, false);
            LocalDate start = date(item.get("startDate")), end = date(item.get("endDate")); if (start != null && end != null && start.isAfter(end)) throw invalid("Experience end must not precede start");
        }
    }
    private LocalDate date(JsonNode node) {
        if (node == null || node.isNull()) return null;
        if (!node.isTextual()) throw invalid("Invalid date");
        try { if (node.asText().matches("\\d{4}-\\d{2}")) return YearMonth.parse(node.asText()).atDay(1); return LocalDate.parse(node.asText()); }
        catch (DateTimeParseException e) { throw invalid("Dates must use valid YYYY-MM or YYYY-MM-DD"); }
    }
    private void safeLink(String value, boolean local) {
        try {
            if (value.matches("(?s).*\\p{Cntrl}.*") || value.contains("\\")) throw new IllegalArgumentException();
            URI uri = URI.create(value);
            if (local && value.startsWith("/") && !value.startsWith("//") && !uri.isAbsolute() && uri.getRawAuthority() == null) return;
            if (!Set.of("http", "https").contains(Objects.requireNonNullElse(uri.getScheme(), "").toLowerCase(Locale.ROOT)) || uri.getHost() == null || uri.getUserInfo() != null) throw new IllegalArgumentException();
        } catch (IllegalArgumentException e) { throw invalid("Only safe HTTP(S) links or local site paths are allowed"); }
    }
    private ObjectNode object(JsonNode node, String field) { if (node == null || !node.isObject()) throw invalid(field + " must be an object"); return (ObjectNode) node; }
    private void bool(JsonNode node, String field) { if (node == null || !node.isBoolean()) throw invalid(field + " must be boolean"); }
    private void checkRevision(Document doc, String revision) { if (revision == null || revision.isBlank()) throw new ApiException(428, "REVISION_REQUIRED", "If-Match is required"); if (!doc.revision().equals(revision)) throw new ApiException(409, "VERSION_CONFLICT", "Resource changed"); }
}
