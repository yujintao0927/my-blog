package com.myblog.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.security.AuthService;
import com.myblog.security.Passwords;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class ContentService implements ContentReader {
    private static final Set<String> TYPES = Set.of("article", "note", "project");
    private static final Set<String> VERSION_FIELDS = Set.of("title", "coverMediaId", "categoryId", "tagIds", "summary", "summaryPublic", "bodyMarkdown", "project", "slug", "publishedAt", "showUpdatedAt");
    private static final Set<String> PROJECT_FIELDS = Set.of("name", "oneLineIntro", "backgroundMarkdown", "responsibilityMarkdown", "resultMarkdown", "techStack", "projectPeriod", "sourceUrl", "demoUrl");
    private static final Pattern MEDIA = Pattern.compile("media:([A-Za-z0-9_-]+)");
    private final DocumentStore store;
    private final Passwords passwords;
    private final ObjectProvider<AuthService> auth;
    private final Clock clock;
    private final ObjectProvider<ContentMediaPolicy> media;
    private final ObjectProvider<AuditSink> audit;
    private final TransactionTemplate transaction;
    private final String origin;
    private final JdbcTemplate jdbc;

    public ContentService(DocumentStore store, Passwords passwords, ObjectProvider<AuthService> auth, Clock clock,
                          ObjectProvider<ContentMediaPolicy> media, PlatformTransactionManager tx,
                          @Value("${blog.public-origin:http://127.0.0.1:8080}") String origin, ObjectProvider<AuditSink> audit, JdbcTemplate jdbc) {
        this.store = store; this.passwords = passwords; this.auth = auth; this.clock = clock;
        this.media = media; this.audit = audit; this.transaction = new TransactionTemplate(tx); this.origin = origin;
        this.jdbc = jdbc;
    }

    @Transactional
    public Document create(ObjectNode input) {
        only(input, Set.of("type", "workingCopy"));
        String type = input.path("type").asText();
        if (!TYPES.contains(type)) throw invalid("内容类型无效");
        ObjectNode working = input.has("workingCopy") ? mergePatch(Jsons.object(), object(input.get("workingCopy"))) : Jsons.object();
        validateWorking(working);
        policy().validateReferences(working);
        ObjectNode data = Jsons.object().put("type", type).put("status", "draft").put("accessMode", "public")
            .put("passwordGeneration", 1).put("hasUnpublishedChanges", true).put("createdAt", now()).put("readCount", 0);
        data.set("workingCopy", working.deepCopy()); data.putArray("aliases");
        Document created = store.create("content", Jsons.id("c_"), data);
        record("content.create", created.id());
        return created;
    }

    public Document editableDocument(String id) {
        Document doc = find(id);
        if (state(doc, "trashed")) throw missing();
        return doc;
    }

    public ObjectNode editable(Document doc) {
        ObjectNode out = Jsons.object().put("id", doc.id()).put("revision", doc.revision());
        for (String field : List.of("type", "status", "workingCopy", "liveVersion", "hasUnpublishedChanges", "accessMode", "schedule", "createdAt", "readCount", "deletedAt", "purgeAt", "slug", "aliases", "savedAt"))
            if (doc.data().has(field)) out.set(field, doc.data().get(field).deepCopy());
        out.put("hasPassword", doc.data().hasNonNull("passwordHash"));
        // Task payload is internal; confirmations and binding details never leave the explicit schedule projection.
        if (out.hasNonNull("schedule")) out.set("schedule", scheduleView(doc));
        return out;
    }

    @Transactional
    public Document save(String id, String revision, ObjectNode input) {
        only(input, Set.of("workingCopy"));
        Document doc = locked(id, revision, false);
        ObjectNode data = doc.data().deepCopy();
        ObjectNode working = object(data.get("workingCopy")).deepCopy();
        ObjectNode patch = object(input.get("workingCopy"));
        only(patch, VERSION_FIELDS);
        mergePatch(working, patch);
        validateWorking(working); policy().validateReferences(working);
        data.set("workingCopy", working); data.put("savedAt", now()).put("hasUnpublishedChanges", true);
        pause(data);
        return store.update("content", id, revision, data);
    }

    @Transactional
    public ObjectNode preview(String id, String revision, ObjectNode input) {
        Document doc = locked(id, revision, false); bodyRevision(input, revision);
        ObjectNode working = object(doc.data().get("workingCopy"));
        validateWorking(working); policy().validateReferences(working);
        ObjectNode result = Jsons.object();
        for (String field : List.of("bodyMarkdown", "project")) if (working.has(field)) result.set(field, working.get(field).deepCopy());
        result.set("media", mediaList(working, id)); result.putObject("renderContext").put("preview", true);
        result.putObject("validation").put("valid", publicationErrors(doc, working).isEmpty());
        return result;
    }

    @Transactional
    public Document publish(String id, String revision, ObjectNode input) {
        only(input, Set.of("revision", "publishedAt", "showUpdatedAt", "confirmPublicMediaIds"));
        Document doc = locked(id, revision, false); bodyRevision(input, revision);
        if (activeSchedule(doc.data())) throw conflict("请先取消发布计划");
        return publishLocked(doc, input, false);
    }

    private Document publishLocked(Document doc, ObjectNode input, boolean scheduled) {
        ObjectNode data = doc.data().deepCopy();
        ObjectNode version = object(data.get("workingCopy")).deepCopy();
        validatePublication(doc, version);
        policy().preflightContent(doc.id(), version, data.path("accessMode").asText(), confirmations(input));
        String slug = data.path("slug").asText();
        if (slug.isBlank()) {
            slug = version.path("slug").asText();
            if (slug.isBlank()) slug = data.path("type").asText() + "-" + doc.id();
            reserveSlug(slug, doc.id()); data.put("slug", slug);
        }
        String publishedAt = data.hasNonNull("liveVersion") ? data.path("liveVersion").path("publishedAt").asText() : version.path("publishedAt").asText(now());
        if (input.hasNonNull("publishedAt")) publishedAt = text(input.get("publishedAt"));
        if (parseTime(publishedAt).isAfter(clock.instant())) throw invalid("发布日期不能在未来");
        version.put("publishedAt", publishedAt).put("updatedAt", now()); version.remove("slug");
        if (input.has("showUpdatedAt")) { bool(input.get("showUpdatedAt")); version.set("showUpdatedAt", input.get("showUpdatedAt")); }
        // Publish-time editor metadata is canonical in workingCopy as well as the live snapshot.
        ObjectNode working = object(data.get("workingCopy"));
        working.set("publishedAt", version.get("publishedAt").deepCopy());
        if (version.has("showUpdatedAt")) working.set("showUpdatedAt", version.get("showUpdatedAt").deepCopy());
        data.set("liveVersion", version); data.put("status", "published").put("hasUnpublishedChanges", false);
        String versionId = history(doc.id(), version, "publish", null).id();
        data.put("publishedVersionId", versionId);
        if (scheduled) object(data.get("schedule")).put("status", "succeeded").put("completedAt", now());
        Document updated = store.update("content", doc.id(), doc.revision(), data);
        policy().recordPublicExposure(publicReferences(version, data.path("accessMode").asText()));
        record(scheduled ? "content.schedule.publish" : "content.publish", doc.id());
        return updated;
    }

    @Transactional
    public Document withdraw(String id, String revision) {
        Document doc = locked(id, revision, false);
        if (!state(doc, "published")) throw conflict("内容尚未发布");
        ObjectNode data = doc.data().deepCopy().put("status", "withdrawn");
        data.remove("schedule"); bumpGeneration(data);
        Document updated = store.update("content", id, revision, data); record("content.withdraw", id); return updated;
    }

    @Transactional
    public Document access(String id, String revision, ObjectNode input) {
        only(input, Set.of("mode", "password", "confirmPreviouslyPublic", "confirmPublicMediaIds"));
        Document doc = locked(id, revision, false);
        String mode = input.path("mode").asText();
        if (!Set.of("public", "password").contains(mode)) throw invalid("访问模式无效");
        if (mode.equals("password") && state(doc, "published") && doc.data().path("accessMode").asText().equals("public") && !input.path("confirmPreviouslyPublic").asBoolean())
            throw invalid("请确认此前公开传播的内容无法收回");
        ObjectNode data = doc.data().deepCopy();
        if (mode.equals("password")) data.put("passwordHash", passwords.hash(input.path("password").asText(null)));
        else data.remove("passwordHash");
        if (state(doc, "published")) policy().preflightContent(id, object(data.get("liveVersion")), mode, confirmations(input));
        data.put("accessMode", mode); bumpGeneration(data); pause(data);
        Document updated = store.update("content", id, revision, data);
        if (state(doc, "published")) policy().recordPublicExposure(publicReferences(object(data.get("liveVersion")), mode));
        record("content.access", id, Jsons.object().put("accessMode", mode)); return updated;
    }

    @Transactional
    public Document trash(String id, String revision) {
        Document doc = locked(id, revision, false);
        ObjectNode data = doc.data().deepCopy().put("status", "trashed").put("deletedAt", now()).put("purgeAt", clock.instant().plus(Duration.ofDays(30)).toString());
        data.remove("schedule"); bumpGeneration(data);
        Document result = store.update("content", id, revision, data); record("content.trash", id); return result;
    }

    @Transactional
    public Document restoreTrash(String id, String revision) {
        Document doc = locked(id, revision, true);
        if (!state(doc, "trashed") || !parseTime(doc.data().path("purgeAt").asText()).isAfter(clock.instant())) throw missing();
        ObjectNode data = doc.data().deepCopy().put("status", "draft").put("hasUnpublishedChanges", true);
        data.remove(List.of("liveVersion", "schedule", "deletedAt", "purgeAt")); bumpGeneration(data);
        Document result = store.update("content", id, revision, data); record("content.restore", id); return result;
    }

    @Transactional
    public void purge(String id, String revision, String confirmedId) {
        Document doc = locked(id, revision, true);
        if (!state(doc, "trashed")) throw conflict("内容不在回收站");
        if (!id.equals(confirmedId)) throw invalid("请确认彻底删除的内容");
        purgeLocked(doc);
    }

    private void purgeLocked(Document doc) {
        for (Document version : versions(doc.id())) store.delete("content-version", version.id(), version.revision());
        for (Document slug : store.list("content-link")) if (slug.data().path("contentId").asText().equals(doc.id())) store.delete("content-link", slug.id(), slug.revision());
        for (String kind : List.of("content-unlock", "content-read"))
            for (Document related : store.list(kind)) if (related.data().path("contentId").asText().equals(doc.id())) store.delete(kind, related.id(), related.revision());
        // Remove only associations; media documents and bytes are independently owned.
        for (Document series : store.list("series")) {
            ObjectNode data = series.data().deepCopy();
            if (removeId(data, "contentIds", doc.id())) store.update("series", series.id(), series.revision(), data);
        }
        store.find("curation", "main").ifPresent(row -> {
            ObjectNode data = row.data().deepCopy(); boolean changed = removeId(data, "featuredIds", doc.id());
            if (data.path("pinnedByType").isObject()) for (String type : TYPES) changed |= removeId(object(data.get("pinnedByType")), type, doc.id());
            if (changed) store.update("curation", row.id(), row.revision(), data);
        });
        store.find("site", "main").ifPresent(row -> {
            ObjectNode data = row.data().deepCopy(); boolean changed = false;
            for (JsonNode section : data.path("homeSections")) if (section.isObject()) changed |= removeId(object(section), "contentIds", doc.id());
            if (changed) store.update("site", row.id(), row.revision(), data);
        });
        store.delete("content", doc.id(), doc.revision()); record("content.purge", doc.id());
    }

    @Transactional
    public Document saveVersion(String id, String revision, ObjectNode input) {
        Document doc = locked(id, revision, false); bodyRevision(input, revision);
        history(id, object(doc.data().get("workingCopy")), "manual", input.path("label").asText(null));
        ObjectNode data = doc.data().deepCopy(); pause(data);
        Document result = store.update("content", id, revision, data); record("content.version", id); return result;
    }

    public List<Document> versions(String id) {
        find(id);
        return store.list("content-version").stream().filter(v -> v.data().path("contentId").asText().equals(id))
            .sorted(Comparator.<Document, String>comparing(v -> v.data().path("createdAt").asText()).thenComparingLong(v -> v.data().path("sequence").asLong()).reversed()).toList();
    }

    public Document version(String id, String versionId) {
        find(id);
        Document version = store.find("content-version", versionId).orElseThrow(ContentService::missing);
        if (!version.data().path("contentId").asText().equals(id)) throw missing();
        return version;
    }

    @Transactional
    public Document restoreVersion(String id, String versionId, String revision) {
        Document doc = locked(id, revision, false);
        if (activeSchedule(doc.data())) throw conflict("请先取消发布计划");
        ObjectNode data = doc.data().deepCopy();
        ObjectNode snapshot = object(version(id, versionId).data().get("snapshot")).deepCopy();
        snapshot.remove("updatedAt");
        data.set("workingCopy", snapshot);
        data.put("hasUnpublishedChanges", true).put("savedAt", now());
        Document result = store.update("content", id, revision, data); record("content.version.restore", id); return result;
    }

    private Document history(String id, ObjectNode snapshot, String reason, String label) {
        List<Document> existing = versions(id);
        long sequence = existing.stream().mapToLong(v -> v.data().path("sequence").asLong()).max().orElse(0) + 1;
        ObjectNode data = Jsons.object().put("contentId", id).put("createdAt", now()).put("reason", reason).put("sequence", sequence);
        data.set("snapshot", snapshot.deepCopy()); if (label != null) data.put("label", label.substring(0, Math.min(200, label.length())));
        Document created = store.create("content-version", Jsons.id("v_"), data);
        for (int i = 29; i < existing.size(); i++) store.delete("content-version", existing.get(i).id(), existing.get(i).revision());
        return created;
    }

    @Transactional
    public Document putSchedule(String id, String revision, ObjectNode input) {
        only(input, Set.of("revision", "publishAt", "confirmPublicMediaIds"));
        Document doc = locked(id, revision, false); bodyRevision(input, revision);
        if (!Set.of("draft", "withdrawn").contains(doc.data().path("status").asText())) throw conflict("仅草稿或已撤下内容可定时发布");
        Instant at = parseTime(input.path("publishAt").asText());
        if (!at.isAfter(clock.instant())) throw invalid("计划时间必须在未来");
        ObjectNode working = object(doc.data().get("workingCopy")); validatePublication(doc, working);
        Set<String> confirmed = confirmations(input);
        policy().preflightContent(id, working, doc.data().path("accessMode").asText(), confirmed);
        ObjectNode data = doc.data().deepCopy();
        ObjectNode schedule = Jsons.object().put("id", Jsons.id("s_")).put("contentId", id).put("publishAt", at.toString())
            .put("timeZone", "Asia/Shanghai").put("targetRevision", "r" + (doc.version() + 1)).put("status", "pending").put("attempts", 0);
        ArrayNode confirmations = schedule.putArray("confirmPublicMediaIds"); confirmed.forEach(confirmations::add);
        schedule.set("mediaRevisions", mediaRevisions(working));
        data.set("schedule", schedule);
        Document result = store.update("content", id, revision, data); record("content.schedule", id); return result;
    }

    @Transactional
    public Document cancelSchedule(String id, String revision) {
        Document doc = locked(id, revision, false);
        if (!activeSchedule(doc.data()) && !doc.data().hasNonNull("schedule")) throw conflict("没有可取消的计划");
        String status = doc.data().path("schedule").path("status").asText();
        if (Set.of("running", "succeeded", "cancelled").contains(status)) throw conflict("计划已执行或执行中");
        ObjectNode data = doc.data().deepCopy(); data.remove("schedule");
        Document result = store.update("content", id, revision, data); record("content.schedule.cancel", id); return result;
    }

    @Transactional
    public Document retrySchedule(String id, String revision, ObjectNode input) {
        Document doc = locked(id, revision, false); bodyRevision(input, revision);
        ObjectNode old = object(doc.data().get("schedule"));
        if (!old.path("status").asText().equals("failed")) throw conflict("仅失败计划可重试");
        if (!old.path("failedRevision").asText().equals(revision)) throw conflict("目标稿已更改，请重新创建计划");
        ObjectNode working = object(doc.data().get("workingCopy")); validatePublication(doc, working);
        Set<String> confirmed = confirmations(input);
        policy().preflightContent(id, working, doc.data().path("accessMode").asText(), confirmed);
        ObjectNode data = doc.data().deepCopy(); ObjectNode schedule = object(data.get("schedule"));
        schedule.put("status", "pending").put("publishAt", now()).put("targetRevision", "r" + (doc.version() + 1)).put("retry", true);
        schedule.remove(List.of("lastError", "failedRevision"));
        ArrayNode array = schedule.putArray("confirmPublicMediaIds"); confirmed.forEach(array::add);
        schedule.set("mediaRevisions", mediaRevisions(working));
        Document result = store.update("content", id, revision, data); record("content.schedule.retry", id); return result;
    }

    /** Invoked by the internal scheduler; every candidate receives an independent database transaction. */
    public void runDueTasks() {
        for (Document candidate : store.list("content")) {
            if (state(candidate, "trashed") && !parseTime(candidate.data().path("purgeAt").asText()).isAfter(clock.instant())) {
                transaction.executeWithoutResult(status -> {
                    Document current = lockIfPresent("content", candidate.id());
                    if (current != null && state(current, "trashed") && !parseTime(current.data().path("purgeAt").asText()).isAfter(clock.instant())) purgeLocked(current);
                });
            } else if (candidate.data().path("schedule").path("status").asText().equals("pending") &&
                       !parseTime(candidate.data().path("schedule").path("publishAt").asText()).isAfter(clock.instant())) {
                try {
                    transaction.executeWithoutResult(status -> executeSchedule(candidate.id()));
                } catch (RuntimeException failure) {
                    String code = failure instanceof ApiException api ? api.getCode() : "TEMPORARILY_UNAVAILABLE";
                    transaction.executeWithoutResult(status -> failSchedule(candidate.id(), candidate.revision(), code));
                }
            }
        }
        for (String kind : List.of("content-unlock", "content-read", "content-unlock-attempt")) {
            for (Document candidate : store.list(kind)) {
                transaction.executeWithoutResult(status -> {
                    Document row = lockIfPresent(kind, candidate.id());
                    if (row == null) return;
                    String expiry = row.data().path("expiresAt").asText();
                    if (!expiry.isBlank() && !parseTime(expiry).isAfter(clock.instant())) store.delete(kind, row.id(), row.revision());
                });
            }
        }
    }

    private void executeSchedule(String id) {
        Document doc = lockIfPresent("content", id);
        if (doc == null || !doc.data().hasNonNull("schedule")) return;
        ObjectNode schedule = object(doc.data().get("schedule"));
        if (!schedule.path("status").asText().equals("pending")) return;
        Instant at = parseTime(schedule.path("publishAt").asText());
        if (at.isAfter(clock.instant())) return;
        if (!doc.revision().equals(schedule.path("targetRevision").asText())) throw conflict("计划稿未确认");
        if (Duration.between(at, clock.instant()).compareTo(Duration.ofMinutes(5)) > 0) throw new ApiException(409, "SCHEDULE_MISSED_WINDOW", "发布计划超时，请手动重试");
        if (!schedule.path("mediaRevisions").equals(mediaRevisions(object(doc.data().get("workingCopy")))))
            throw new ApiException(409, "MEDIA_CONFIRMATION_CHANGED", "媒体状态已改变，请重新确认发布计划");
        ObjectNode working = doc.data().deepCopy();
        object(working.get("schedule")).put("status", "running").put("attempts", schedule.path("attempts").asInt() + 1);
        ObjectNode input = Jsons.object(); input.set("confirmPublicMediaIds", schedule.path("confirmPublicMediaIds").deepCopy());
        publishLocked(new Document(id, doc.version(), working), input, true);
    }

    private void failSchedule(String id, String expected, String code) {
        Document doc = lockIfPresent("content", id);
        if (doc == null) return;
        if (!doc.revision().equals(expected) || !doc.data().path("schedule").path("status").asText().equals("pending")) return;
        ObjectNode data = doc.data().deepCopy(); ObjectNode schedule = object(data.get("schedule"));
        schedule.put("status", "failed").put("lastError", code).put("failedRevision", "r" + (doc.version() + 1)).put("attempts", schedule.path("attempts").asInt() + 1);
        store.update("content", id, expected, data);
        AuditSink sink = audit.getIfAvailable();
        if (sink == null) throw new ApiException(503, "TEMPORARILY_UNAVAILABLE", "审计服务暂不可用");
        sink.record("content.schedule.failed", id, "failed", Jsons.object().put("code", code));
    }

    public ObjectNode scheduleView(Document doc) {
        ObjectNode out = Jsons.object(); JsonNode schedule = doc.data().path("schedule");
        for (String field : List.of("id", "contentId", "publishAt", "timeZone", "targetRevision", "status", "lastError", "attempts"))
            if (schedule.has(field)) out.set(field, schedule.get(field).deepCopy());
        return out;
    }

    @Transactional
    public Document links(String id, String revision, String slug) {
        Document doc = locked(id, revision, false); reserveSlug(slug, id);
        ObjectNode data = doc.data().deepCopy(); String previous = data.path("slug").asText();
        if (!previous.isBlank() && !previous.equals(slug) && !ids(data.get("aliases")).contains(previous)) data.withArray("aliases").add(previous);
        data.put("slug", slug); pause(data);
        Document updated = store.update("content", id, revision, data); record("content.links", id); return updated;
    }

    public ObjectNode linkView(Document doc) {
        ObjectNode out = Jsons.object().put("revision", doc.revision()).put("canonicalSlug", doc.data().path("slug").asText());
        out.put("url", "/c/" + doc.data().path("slug").asText()); out.set("aliases", doc.data().path("aliases").deepCopy()); return out;
    }

    public ObjectNode resolve(String slug) {
        Document reservation = store.find("content-link", slug).orElseThrow(ContentService::missing);
        Document doc = publishedContent(reservation.data().path("contentId").asText());
        String canonical = doc.data().path("slug").asText();
        return Jsons.object().put("contentId", doc.id()).put("canonicalUrl", "/c/" + canonical).put("redirected", !canonical.equals(slug));
    }

    private void reserveSlug(String slug, String id) {
        if (slug == null || !slug.matches("[a-z0-9][a-z0-9_-]{0,119}") || Set.of("admin", "api", "rss", "sitemap", "login", "preview").contains(slug)) throw invalid("稳定地址无效或为保留名称");
        Optional<Document> old = store.find("content-link", slug);
        if (old.isPresent()) {
            if (!old.get().data().path("contentId").asText().equals(id)) throw new ApiException(409, "SLUG_CONFLICT", "稳定地址已被占用");
            return;
        }
        try { store.create("content-link", slug, Jsons.object().put("contentId", id)); }
        catch (ApiException ex) { throw new ApiException(409, "SLUG_CONFLICT", "稳定地址已被占用"); }
    }

    @Override public Document publishedContent(String id) {
        Document doc = find(id);
        if (!state(doc, "published") || !doc.data().hasNonNull("liveVersion")) throw missing();
        return doc;
    }

    @Override public boolean canRead(Document doc, HttpServletRequest request) {
        if (!state(doc, "published") || !doc.data().hasNonNull("liveVersion")) return false;
        if (doc.data().path("accessMode").asText().equals("public") || isAdmin(request)) return true;
        String token = cookie(request, "blog_unlock_" + doc.id());
        if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) return false;
        Optional<Document> row = store.find("content-unlock", digest(token));
        if (row.isEmpty()) return false;
        JsonNode grant = row.get().data();
        return doc.id().equals(grant.path("contentId").asText()) &&
            doc.data().path("passwordGeneration").asLong() == grant.path("passwordGeneration").asLong() &&
            parseTime(grant.path("expiresAt").asText()).isAfter(clock.instant());
    }

    @Override public ObjectNode publicCard(Document doc, HttpServletRequest request) {
        if (!state(doc, "published")) throw missing();
        ObjectNode live = object(doc.data().get("liveVersion"));
        ObjectNode out = Jsons.object().put("id", doc.id()).put("type", doc.data().path("type").asText()).put("typeName", typeName(doc.data().path("type").asText()))
            .put("slug", doc.data().path("slug").asText()).put("url", "/c/" + doc.data().path("slug").asText())
            .put("accessMode", doc.data().path("accessMode").asText()).put("locked", !canRead(doc, request));
        String title = live.path("title").asText();
        if (doc.data().path("type").asText().equals("project")) title = live.path("project").path("name").asText(title);
        if (!title.isBlank()) out.put("title", title);
        if (live.has("publishedAt")) out.set("publishedAt", live.get("publishedAt"));
        if (live.path("summaryPublic").asBoolean()) {
            String summary = live.path("summary").asText(live.path("project").path("oneLineIntro").asText());
            if (!summary.isBlank()) out.put("summary", summary);
        }
        if (live.path("showUpdatedAt").asBoolean() && live.has("updatedAt")) out.set("updatedAt", live.get("updatedAt"));
        if (showReadCount()) out.set("readCount", doc.data().path("readCount"));
        if (live.hasNonNull("coverMediaId")) out.set("cover", publicMedia(live.path("coverMediaId").asText(), null));
        store.find("category", live.path("categoryId").asText()).ifPresent(category -> out.set("category", organization(category)));
        ArrayNode tags = out.putArray("tags");
        for (String tag : ids(live.get("tagIds"))) store.find("tag", tag).ifPresent(row -> tags.add(organization(row)));
        return out;
    }

    public ObjectNode metadata(String id, HttpServletRequest request) {
        Document doc = publishedContent(id); ObjectNode card = publicCard(doc, request); ArrayNode series = card.putArray("series");
        for (Document row : store.list("series")) if (row.data().path("visible").asBoolean() && ids(row.data().get("contentIds")).contains(id)) series.add(organization(row));
        return card;
    }

    public ObjectNode body(String id, HttpServletRequest request) {
        Document doc = publishedContent(id);
        if (!canRead(doc, request)) throw new ApiException(403, "CONTENT_LOCKED", "请先解锁内容");
        ObjectNode out = publicCard(doc, request); ObjectNode live = object(doc.data().get("liveVersion"));
        for (String field : List.of("bodyMarkdown", "project")) if (live.has(field)) out.set(field, live.get(field).deepCopy());
        out.set("media", mediaList(live, id)); return out;
    }

    @Transactional(noRollbackFor = ApiException.class)
    public ObjectNode unlock(String id, String raw, HttpServletRequest request, HttpServletResponse response) {
        checkOrigin(request);
        publishedContent(id);
        Document doc = store.lock("content", id);
        if (!doc.data().path("accessMode").asText().equals("password")) throw conflict("该内容无需解锁");
        String attemptId = digest(id + "|" + request.getRemoteAddr());
        Optional<Document> attempt = store.find("content-unlock-attempt", attemptId);
        if (attempt.isPresent()) {
            Document locked = store.lock("content-unlock-attempt", attemptId);
            if (parseTime(locked.data().path("expiresAt").asText()).isAfter(clock.instant()) && locked.data().path("failures").asInt() >= 5) {
                response.setHeader("Retry-After", "900"); throw new ApiException(429, "RATE_LIMITED", "请稍后重试");
            }
            attempt = Optional.of(locked);
        }
        if (!passwords.matches(raw, doc.data().path("passwordHash").asText())) {
            ObjectNode data = Jsons.object().put("failures", 1).put("expiresAt", clock.instant().plusSeconds(900).toString());
            if (attempt.isPresent()) {
                Document old = attempt.get();
                if (parseTime(old.data().path("expiresAt").asText()).isAfter(clock.instant())) data.put("failures", old.data().path("failures").asInt() + 1).put("expiresAt", old.data().path("expiresAt").asText());
                store.update("content-unlock-attempt", attemptId, old.revision(), data);
            } else store.create("content-unlock-attempt", attemptId, data);
            throw new ApiException(403, "INVALID_CONTENT_PASSWORD", "内容密码错误");
        }
        if (attempt.isPresent()) store.delete("content-unlock-attempt", attemptId, attempt.get().revision());
        String token = randomToken(); String expiry = clock.instant().plus(Duration.ofDays(7)).toString();
        store.create("content-unlock", digest(token), Jsons.object().put("contentId", id).put("passwordGeneration", doc.data().path("passwordGeneration").asLong()).put("expiresAt", expiry));
        setCookie(response, "blog_unlock_" + id, token, Duration.ofDays(7));
        return Jsons.object().put("contentId", id).put("unlocked", true).put("expiresAt", expiry);
    }

    @Transactional
    public void revokeAllCredentials() {
        for (Document grant : store.list("content-unlock")) store.delete("content-unlock", grant.id(), grant.revision());
    }

    @Transactional
    public ObjectNode read(String id, HttpServletRequest request, HttpServletResponse response) {
        publishedContent(id);
        Document doc = store.lock("content", id);
        if (!state(doc, "published")) throw missing();
        if (!canRead(doc, request)) throw new ApiException(403, "CONTENT_LOCKED", "请先解锁内容");
        if (isAdmin(request)) return Jsons.object().put("counted", false);
        String browser = cookie(request, "blog_reader");
        if (browser == null || !browser.matches("[A-Za-z0-9_-]{43}")) { browser = randomToken(); setCookie(response, "blog_reader", browser, Duration.ofDays(7)); }
        String readId = digest(id + "|" + browser);
        Optional<Document> old = store.find("content-read", readId);
        boolean counted = old.isEmpty() || !parseTime(old.get().data().path("expiresAt").asText()).isAfter(clock.instant());
        if (counted) {
            ObjectNode row = Jsons.object().put("contentId", id).put("expiresAt", clock.instant().plusSeconds(1800).toString());
            if (old.isEmpty()) store.create("content-read", readId, row); else store.update("content-read", readId, old.get().revision(), row);
            ObjectNode data = doc.data().deepCopy().put("readCount", doc.data().path("readCount").asLong() + 1);
            // lock() already holds the content row and shared restore barrier in this transaction.
            // Revision tracks editing/lifecycle changes; counts must not invalidate an editor's If-Match.
            int changed = jdbc.update("UPDATE blog_documents SET payload=JSON_SET(payload,'$.readCount',?) WHERE kind='content' AND id=? AND version=?",
                data.path("readCount").asLong(), id, doc.version());
            if (changed != 1) throw new ApiException(409, "VERSION_CONFLICT", "内容已改变，请重新加载");
            doc = new Document(id, doc.version(), data);
        }
        ObjectNode out = Jsons.object().put("counted", counted); if (showReadCount()) out.set("readCount", doc.data().path("readCount")); return out;
    }

    @Override public Set<String> references(ObjectNode version) {
        Set<String> found = new LinkedHashSet<>();
        if (version.hasNonNull("coverMediaId") && !version.path("coverMediaId").asText().isBlank()) found.add(version.path("coverMediaId").asText());
        scanReferences(version.get("bodyMarkdown"), found); scanReferences(version.get("project"), found); return Collections.unmodifiableSet(found);
    }
    private void scanReferences(JsonNode node, Set<String> found) {
        if (node == null) return;
        if (node.isTextual()) { var matcher = MEDIA.matcher(node.asText()); while (matcher.find()) found.add(matcher.group(1)); }
        else if (node.isContainerNode()) node.forEach(child -> scanReferences(child, found));
    }
    private Set<String> publicReferences(ObjectNode version, String mode) {
        if (mode.equals("public")) return references(version);
        String cover = version.path("coverMediaId").asText(); return cover.isBlank() ? Set.of() : Set.of(cover);
    }
    private ObjectNode mediaRevisions(ObjectNode version) {
        ObjectNode revisions = Jsons.object();
        for (String id : new TreeSet<>(references(version))) {
            Document row = lockIfPresent("media", id);
            if (row != null) revisions.put(id, row.revision());
        }
        return revisions;
    }
    private ArrayNode mediaList(ObjectNode version, String contentId) {
        ArrayNode out = Jsons.object().putArray("items"); references(version).forEach(id -> out.add(publicMedia(id, contentId))); return out;
    }
    private ObjectNode publicMedia(String id, String contentId) {
        ObjectNode out = Jsons.object().put("id", id).put("url", "/api/v1/media/" + id + "/file" + (contentId == null ? "" : "?contentId=" + contentId));
        store.find("media", id).ifPresent(doc -> { if (doc.data().has("mime")) out.set("mime", doc.data().get("mime")); });
        return out;
    }
    private ObjectNode organization(Document row) {
        ObjectNode out = Jsons.object().put("id", row.id()); for (String field : List.of("name", "slug")) if (row.data().has(field)) out.set(field, row.data().get(field)); return out;
    }

    private void validateWorking(ObjectNode version) {
        only(version, VERSION_FIELDS);
        for (String field : List.of("title", "coverMediaId", "categoryId", "summary", "bodyMarkdown", "slug", "publishedAt")) if (version.has(field)) text(version.get(field));
        for (String field : List.of("summaryPublic", "showUpdatedAt")) if (version.has(field)) bool(version.get(field));
        if (version.has("tagIds")) ids(version.get("tagIds"));
        if (version.hasNonNull("project")) {
            ObjectNode project = object(version.get("project")); only(project, PROJECT_FIELDS);
            project.fields().forEachRemaining(e -> { if (e.getKey().equals("techStack")) ids(e.getValue()); else text(e.getValue()); });
            for (String field : List.of("sourceUrl", "demoUrl")) if (project.hasNonNull(field) && !project.path(field).asText().isBlank()) url(project.path(field).asText());
        }
        for (String tag : ids(version.get("tagIds"))) if (store.find("tag", tag).isEmpty()) throw invalid("标签不存在");
        if (version.hasNonNull("categoryId") && store.find("category", version.path("categoryId").asText()).isEmpty()) throw invalid("分类不存在");
        MarkdownSafety.validate(version.path("bodyMarkdown").asText());
        for (String field : List.of("backgroundMarkdown", "responsibilityMarkdown", "resultMarkdown"))
            MarkdownSafety.validate(version.path("project").path(field).asText());
        if (version.has("publishedAt") && parseTime(version.path("publishedAt").asText()).isAfter(clock.instant())) throw invalid("发布日期不能在未来");
    }
    private List<String> publicationErrors(Document doc, ObjectNode working) {
        List<String> errors = new ArrayList<>(); String type = doc.data().path("type").asText();
        if (type.equals("article") && (working.path("title").asText().isBlank() || working.path("bodyMarkdown").asText().isBlank())) errors.add("长文章需要标题和正文");
        if (type.equals("note") && working.path("bodyMarkdown").asText().isBlank() && working.path("coverMediaId").asText().isBlank()) errors.add("短记录需要文字、图片或链接");
        if (type.equals("project")) {
            JsonNode project = working.path("project");
            if (project.path("name").asText().isBlank() || java.util.stream.Stream.of("oneLineIntro", "backgroundMarkdown", "responsibilityMarkdown", "resultMarkdown").allMatch(k -> project.path(k).asText().isBlank())) errors.add("项目需要名称和描述");
        }
        if (doc.data().path("accessMode").asText().equals("password") && !doc.data().hasNonNull("passwordHash")) errors.add("密码模式尚未设置密码");
        return errors;
    }
    private void validatePublication(Document doc, ObjectNode working) { validateWorking(working); List<String> errors = publicationErrors(doc, working); if (!errors.isEmpty()) throw invalid(String.join("；", errors)); }
    private Document find(String id) { return store.find("content", id).orElseThrow(ContentService::missing); }
    private Document lockIfPresent(String kind, String id) {
        try { return store.lock(kind, id); }
        catch (ApiException ex) { if (ex.getStatus() == 404) return null; throw ex; }
    }
    private Document locked(String id, String revision, boolean includeTrash) {
        if (revision == null || revision.isBlank()) throw new ApiException(428, "REVISION_REQUIRED", "需要内容版本");
        Document doc = store.lock("content", id);
        if (!includeTrash && state(doc, "trashed")) throw missing();
        if (!doc.revision().equals(revision)) throw new ApiException(409, "VERSION_CONFLICT", "内容已改变，请重新加载");
        return doc;
    }
    private void bodyRevision(ObjectNode input, String revision) {
        if (input.has("revision") && !input.path("revision").asText().equals(revision)) throw new ApiException(409, "VERSION_CONFLICT", "请求正文版本不一致");
    }
    private static boolean state(Document doc, String state) { return doc.data().path("status").asText().equals(state); }
    private static void bumpGeneration(ObjectNode data) { data.put("passwordGeneration", data.path("passwordGeneration").asLong() + 1); }
    private static boolean activeSchedule(ObjectNode data) { return Set.of("pending", "running", "needs_confirmation").contains(data.path("schedule").path("status").asText()); }
    private static void pause(ObjectNode data) { if (activeSchedule(data)) object(data.get("schedule")).put("status", "needs_confirmation"); }
    private ContentMediaPolicy policy() { ContentMediaPolicy value = media.getIfAvailable(); if (value == null) throw new ApiException(503, "TEMPORARILY_UNAVAILABLE", "媒体服务暂不可用"); return value; }
    private void record(String action, String id) { record(action, id, Jsons.object()); }
    private void record(String action, String id, ObjectNode details) { AuditSink sink = audit.getIfAvailable(); if (sink == null) throw new ApiException(503, "TEMPORARILY_UNAVAILABLE", "审计服务暂不可用"); sink.record(action, id, "succeeded", details); }
    public boolean isAdmin(HttpServletRequest request) { AuthService value = auth.getIfAvailable(); return value != null && request != null && value.isAdmin(request); }
    public void requireAdmin(HttpServletRequest request, boolean write) { AuthService value = auth.getIfAvailable(); if (value == null) throw new ApiException(503, "TEMPORARILY_UNAVAILABLE", "认证服务暂不可用"); if (write) value.requireWrite(request); else value.requireAdmin(request); }
    private boolean showReadCount() { return store.find("site", "main").map(site -> site.data().path("showReadCount").asBoolean()).orElse(false); }
    private void checkOrigin(HttpServletRequest request) { if (!origin.equals(request.getHeader("Origin"))) throw new ApiException(403, "CSRF_FAILED", "请求来源无效"); }
    private void setCookie(HttpServletResponse response, String name, String token, Duration age) { response.addHeader("Set-Cookie", ResponseCookie.from(name, token).httpOnly(true).secure(origin.startsWith("https://")).sameSite("Strict").path("/").maxAge(age).build().toString()); }
    private static String cookie(HttpServletRequest request, String name) { if (request == null || request.getCookies() == null) return null; for (Cookie cookie : request.getCookies()) if (cookie.getName().equals(name)) return cookie.getValue(); return null; }
    private static String randomToken() { byte[] bytes = new byte[32]; new SecureRandom().nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
    private static String digest(String value) { try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); } catch (java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); } }
    private String now() { return clock.instant().toString(); }
    public static Instant parseTime(String value) { try { return OffsetDateTime.parse(value).toInstant(); } catch (RuntimeException ex) { throw invalid("时间需包含时区"); } }
    public static String typeName(String type) { return switch (type) { case "article" -> "长文章"; case "note" -> "短记录"; case "project" -> "项目作品"; default -> ""; }; }
    public static Set<String> ids(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return Set.of();
        if (!node.isArray()) throw invalid("需要 ID 数组");
        Set<String> ids = new LinkedHashSet<>();
        node.forEach(item -> { String id = text(item); if (id.isBlank() || !ids.add(id)) throw invalid("数组含空值或重复项"); }); return ids;
    }
    private static Set<String> confirmations(ObjectNode input) {
        JsonNode node = input.get("confirmPublicMediaIds");
        if (node == null) return Set.of();
        if (!node.isArray()) throw new ApiException(400, "INVALID_REQUEST", "公开媒体确认需要数组");
        try { return ids(node); } catch (ApiException ex) { throw new ApiException(400, "INVALID_REQUEST", "公开媒体确认格式无效"); }
    }
    public static ObjectNode object(JsonNode value) { if (!(value instanceof ObjectNode result)) throw new ApiException(400, "INVALID_REQUEST", "需要 JSON 对象"); return result; }
    private static String text(JsonNode node) { if (node == null || !node.isTextual() || node.asText().length() > 1_000_000) throw new ApiException(400, "INVALID_REQUEST", "文本字段无效"); return node.asText(); }
    private static void bool(JsonNode node) { if (!node.isBoolean()) throw new ApiException(400, "INVALID_REQUEST", "需要布尔值"); }
    private static void only(ObjectNode node, Set<String> fields) { node.fieldNames().forEachRemaining(field -> { if (!fields.contains(field)) throw invalid("不支持的字段：" + field); }); }
    private static void url(String value) { try { java.net.URI uri = java.net.URI.create(value); if (!Set.of("https", "http").contains(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null) throw invalid("外链无效"); } catch (IllegalArgumentException ex) { throw invalid("外链无效"); } }
    private static boolean removeId(ObjectNode data, String field, String id) { if (!data.path(field).isArray() || !ids(data.get(field)).contains(id)) return false; Set<String> retained = new LinkedHashSet<>(ids(data.get(field))); retained.remove(id); ArrayNode array = data.putArray(field); retained.forEach(array::add); return true; }
    private static ObjectNode mergePatch(ObjectNode target, ObjectNode patch) {
        patch.fields().forEachRemaining(entry -> {
            JsonNode value = entry.getValue(); String field = entry.getKey();
            if (value.isNull()) target.remove(field);
            else if (value.isObject()) target.set(field, mergePatch(target.path(field).isObject() ? object(target.get(field)) : Jsons.object(), object(value)));
            else target.set(field, value.deepCopy());
        });
        return target;
    }
    private static ApiException invalid(String message) { return new ApiException(422, "VALIDATION_FAILED", message); }
    private static ApiException conflict(String message) { return new ApiException(409, "STATE_CONFLICT", message); }
    private static ApiException missing() { return new ApiException(404, "NOT_FOUND", "内容不存在"); }
}
