package com.myblog.acceptance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.Document;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.ZipInputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.assertj.core.api.Assertions.*;

@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CrossDomainAcceptanceIT extends AcceptanceSupport {
    @Order(1) @ParameterizedTest(name="lifecycle {0}") @ValueSource(strings={"article", "note", "project"})
    void threeTypesKeepDraftPrivateAndFollowLifecycle(String type) throws Exception {
        String live = "FIXTURE_LIVE_A_" + type;
        String draft = "FIXTURE_DRAFT_B_" + type;
        ObjectNode content = create(type, live); String id = content.path("id").asText();
        expect(request(anonymous, "GET", "/contents/" + id, null, null, null), 404);
        String publishKey = UUID.randomUUID().toString();
        ObjectNode publication = object().put("revision", revision(content));
        Reply firstPublication = expect(request(administrator, "POST", "/admin/contents/" + id + "/publish", publication, revision(content), publishKey), 200);
        Reply replayPublication = expect(request(administrator, "POST", "/admin/contents/" + id + "/publish", publication, revision(content), publishKey), 200);
        assertThat(replayPublication.text().equals(firstPublication.text())).as("real publication replays complete result").isTrue();
        content = firstPublication.data();
        String oldSlug = content.path("slug").asText();
        ObjectNode versions = get(administrator, "/admin/contents/" + id + "/versions");
        String originalVersion = versions.path("items").get(0).path("id").asText();
        int historyCount = versions.path("items").size();
        assertThat(historyCount).as("publication replay creates one historical version").isEqualTo(1);
        ObjectNode patch = object(); ObjectNode working = patch.putObject("workingCopy").put("bodyMarkdown", draft);
        if (type.equals("project")) working.putObject("project").put("backgroundMarkdown", draft);
        content = expect(request(administrator, "PATCH", "/admin/contents/" + id, patch, revision(content), null), 200).data();
        assertThat(get(anonymous, "/contents/" + id + "/body").path("bodyMarkdown").asText().equals(live)).isTrue();
        assertThat(get(administrator, "/admin/contents/" + id + "/versions").path("items").size()).isEqualTo(historyCount);
        ObjectNode preview = expect(request(administrator, "POST", "/admin/contents/" + id + "/preview", object().put("revision", revision(content)), revision(content), null), 200).data();
        assertThat(preview.path("bodyMarkdown").asText().equals(draft)).isTrue();
        expect(request(anonymous, "POST", "/admin/contents/" + id + "/preview", object().put("revision", revision(content)), revision(content), null), 401);
        for (String path : List.of("/contents", "/contents/" + id, "/contents/" + id + "/navigation", "/archives", "/rss.xml", "/sitemap.xml", "/c/" + oldSlug)) {
            absent(expect(request(anonymous, "GET", path, null, null, null), 200).text(), draft, "FIXTURE_PRIVATE_SUMMARY_" + type, "FIXTURE_PRIVATE_PROJECT_INTRO", "passwordHash", "csrfToken");
        }
        assertThat(get(anonymous, "/contents?q=" + draft).path("items").size()).as("body and working copy are not searchable").isZero();
        assertThat(get(anonymous, "/contents?q=FIXTURE_PRIVATE_SUMMARY_" + type).path("items").size()).as("private summary is not searchable").isZero();
        ObjectNode manual = expect(request(administrator, "POST", "/admin/contents/" + id + "/versions", object().put("revision", revision(content)).put("label", "fixture manual version"), revision(content), "manual-" + UUID.randomUUID()), 200).data();
        content = current(id);
        get(administrator, "/admin/contents/" + id + "/versions/" + manual.path("versionId").asText());
        content = publish(content);
        assertThat(get(anonymous, "/contents/" + id + "/body").path("bodyMarkdown").asText().equals(draft)).isTrue();
        content = expect(request(administrator, "POST", "/admin/contents/" + id + "/versions/" + originalVersion + "/restore", object(), revision(content), UUID.randomUUID().toString()), 200).data();
        assertThat(content.path("workingCopy").path("bodyMarkdown").asText().equals(live)).isTrue();
        assertThat(get(anonymous, "/contents/" + id + "/body").path("bodyMarkdown").asText().equals(draft)).isTrue();
        ObjectNode links = get(administrator, "/admin/contents/" + id + "/links");
        String newSlug = "fixture-" + type + "-" + UUID.randomUUID().toString().substring(0,8);
        expect(request(administrator, "PUT", "/admin/contents/" + id + "/links", object().put("slug", newSlug), revision(links), null), 200);
        assertThat(expect(request(anonymous, "GET", "/c/" + oldSlug, null, null, null), 308).headers().firstValue("Location")).hasValue("/c/" + newSlug);
        assertThat(get(anonymous, "/links/resolve?slug=" + oldSlug).path("redirected").asBoolean()).isTrue();
        content = protect(current(id), CONTENT_PASSWORD);
        expect(request(anonymous, "GET", "/contents/" + id + "/body", null, null, null), 403);
        Actor unlocked = new Actor();
        expect(request(unlocked, "POST", "/contents/" + id + "/unlock", object().put("password", CONTENT_PASSWORD), null, null), 200);
        expect(request(unlocked, "GET", "/contents/" + id + "/body", null, null, null), 200);
        String protectedLive = draft;
        for (String path : List.of("/contents", "/contents/" + id, "/rss.xml", "/sitemap.xml", "/c/" + newSlug)) absent(expect(request(anonymous, "GET", path, null, null, null), 200).text(), protectedLive, live, CONTENT_PASSWORD, "passwordHash");
        content = protect(current(id), CONTENT_PASSWORD + "-changed");
        expect(request(unlocked, "GET", "/contents/" + id + "/body", null, null, null), 403);
        content = expect(request(administrator, "POST", "/admin/contents/" + id + "/withdraw", null, revision(content), null), 200).data();
        expect(request(unlocked, "GET", "/contents/" + id, null, null, null), 404);
        content = expect(request(administrator, "DELETE", "/admin/contents/" + id, null, revision(content), null), 200).data();
        assertThat(get(administrator, "/admin/trash").path("items").toString().contains(id)).isTrue();
        content = expect(request(administrator, "POST", "/admin/trash/" + id + "/restore", object(), revision(content), UUID.randomUUID().toString()), 200).data();
        assertThat(content.path("status").asText()).isEqualTo("draft");
        expect(request(anonymous, "GET", "/contents/" + id, null, null, null), 404);
        content = expect(request(administrator, "DELETE", "/admin/contents/" + id, null, revision(content), null), 200).data();
        ObjectNode confirmation = object(); confirmation.putObject("confirmation").put("contentId", id);
        expect(request(administrator, "DELETE", "/admin/trash/" + id, confirmation, revision(content), null), 204);
        expect(request(administrator, "GET", "/admin/contents/" + id, null, null, null), 404);
    }

    @Order(2) @Test void protocolConcurrencyCsrfIdempotencyAndActualAccountRevocation() throws Exception {
        ObjectNode content = create("note", "FIXTURE_PROTOCOL_BODY"); String id = content.path("id").asText();
        Reply page = expect(request(administrator, "GET", "/admin/contents?page=1&pageSize=1", null, null, null), 200);
        assertThat(page.json().path("page").path("size").asInt()).isEqualTo(1);
        assertThat(page.data().path("items").size()).isEqualTo(1);
        expect(request(new Actor(), "POST", "/admin/session", object().put("username", "acceptance-admin").put("password", ADMIN_PASSWORD).toString().getBytes(StandardCharsets.UTF_8),
                "application/json", null, null, "https://cross-origin.invalid", false, Map.of()), 403);
        Reply invalid = expect(request(anonymous, "GET", "/contents?pageSize=101", null, null, null), 400);
        assertThat(invalid.json().path("error").path("requestId").asText().isBlank()).isFalse();
        expect(request(administrator, "PATCH", "/admin/contents/" + id, object().set("workingCopy", object().put("bodyMarkdown", "uncommitted")), null, null), 428);
        expect(request(administrator, "PATCH", "/admin/contents/" + id, object().set("workingCopy", object()), "abc", null), 400);
        byte[] payload = object().set("workingCopy", object().put("bodyMarkdown", "CSRF_REJECTED_CANARY")).toString().getBytes(StandardCharsets.UTF_8);
        expect(request(administrator, "PATCH", "/admin/contents/" + id, payload, "application/json", revision(content), null, ORIGIN, false, Map.of()), 403);
        expect(request(administrator, "PATCH", "/admin/contents/" + id, payload, "application/json", revision(content), null, "https://cross-origin.invalid", true, Map.of()), 403);
        assertThat(revision(current(id))).isEqualTo(revision(content));
        absent(current(id).toString(), "CSRF_REJECTED_CANARY");
        String oldRevision = revision(content);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var pending = new ArrayList<Future<Reply>>();
            for (int i=0;i<2;i++) { int index = i; pending.add(executor.submit(() -> request(administrator, "PATCH", "/admin/contents/" + id, object().set("workingCopy", object().put("bodyMarkdown", "winner " + index)), oldRevision, null))); }
            assertThat(List.of(pending.get(0).get().status(), pending.get(1).get().status())).containsExactlyInAnyOrder(200,409);
        }
        String key = UUID.randomUUID().toString(); ObjectNode createBody = object().put("type", "note"); createBody.putObject("workingCopy").put("bodyMarkdown", "fixture idempotent");
        try (var executor = Executors.newFixedThreadPool(4)) {
            var pending = new ArrayList<Future<Reply>>();
            for (int i=0;i<4;i++) pending.add(executor.submit(() -> request(administrator, "POST", "/admin/contents", createBody, null, key)));
            String result = null;
            for (var future : pending) { Reply reply = expect(future.get(), 201); if (result == null) result = reply.data().path("id").asText(); assertThat(reply.data().path("id").asText()).isEqualTo(result); }
        }
        expect(request(administrator, "POST", "/admin/contents", object().put("type", "article"), null, key), 409);
        content = current(id);
        ObjectNode scheduled = object().put("revision", revision(content)).put("publishAt", Instant.now().plusSeconds(3600).toString());
        content = expect(request(administrator, "PUT", "/admin/contents/" + id + "/schedule", scheduled, revision(content), null), 200).data();
        get(administrator, "/admin/schedules");
        expect(request(administrator, "POST", "/admin/contents/" + id + "/schedule/retry", object().put("revision", revision(content)), revision(content), UUID.randomUUID().toString()), 409);
        expect(request(administrator, "DELETE", "/admin/contents/" + id + "/schedule", null, revision(content), null), 200);
        get(administrator, "/admin/session"); Actor second = login(ADMIN_PASSWORD);
        expect(request(administrator, "PUT", "/admin/password", object().put("currentPassword", ADMIN_PASSWORD).put("newPassword", ADMIN_PASSWORD + "-new"), null, null), 200);
        expect(request(second, "GET", "/admin/session", null, null, null), 401);
        Actor replacement = login(ADMIN_PASSWORD + "-new");
        expect(request(replacement, "DELETE", "/admin/session", null, null, null), 204);
        expect(request(replacement, "GET", "/admin/session", null, null, null), 401);
    }

    @Order(3) @Test void realMultipartAndPerContentCookiesProtectEveryMediaVariant() throws Exception {
        byte[] image = png(); String firstMedia = upload("fixture-private-a.png", "image/png", image);
        String secondMedia = upload("fixture-private-b.png", "image/png", image);
        String shared = upload("fixture-shared.png", "image/png", image);
        ObjectNode a = create("article", "![A](media:" + firstMedia + ") ![shared](media:" + shared + ")"); a = publish(protect(a, CONTENT_PASSWORD));
        ObjectNode b = create("note", "![B](media:" + secondMedia + ") ![shared](media:" + shared + ")"); b = publish(protect(b, CONTENT_PASSWORD));
        String aId = a.path("id").asText(), bId = b.path("id").asText();
        Actor jarA = new Actor(); Actor jarB = new Actor();
        expect(request(jarA, "POST", "/contents/" + aId + "/unlock", object().put("password", CONTENT_PASSWORD), null, null), 200);
        expect(request(jarB, "POST", "/contents/" + bId + "/unlock", object().put("password", CONTENT_PASSWORD), null, null), 200);
        get(jarA, "/contents/" + aId + "/body");
        expect(request(jarA, "GET", "/contents/" + bId + "/body", null, null, null), 403);
        for (String variant : List.of("original", "display", "thumbnail")) {
            String valid = "/media/" + firstMedia + "/file?variant=" + variant + "&contentId=" + aId;
            expect(request(jarA, "GET", valid, null, null, null), 200);
            expect(request(jarB, "GET", valid, null, null, null), 403);
            expect(request(jarA, "GET", "/media/" + secondMedia + "/file?variant=" + variant + "&contentId=" + aId, null, null, null), 403);
            Reply head = request(anonymous, "HEAD", valid, new byte[0], null, null, null, null, false, Map.of("Range", "bytes=0-3"));
            assertThat(head.status()).isEqualTo(403); assertThat(head.bytes()).isEmpty();
            expect(request(anonymous, "GET", valid, new byte[0], null, null, null, null, false,
                    Map.of("If-None-Match", "*", "If-Modified-Since", "Wed, 01 Jan 2031 00:00:00 GMT")), 403);
            Reply range = request(jarA, "GET", valid, new byte[0], null, null, null, null, false, Map.of("Range", "bytes=0-3"));
            assertThat(range.status()).isEqualTo(206); assertThat(range.bytes()).hasSize(4);
        }
        expect(request(jarA, "GET", "/media/" + shared + "/file?contentId=" + aId, null, null, null), 200);
        expect(request(jarB, "GET", "/media/" + shared + "/file?contentId=" + bId, null, null, null), 200);
        expect(request(anonymous, "POST", "/contents/" + aId + "/reads", null, null, null), 403);
        String beforeVisitorRead = revision(current(aId));
        assertThat(expect(request(jarA, "POST", "/contents/" + aId + "/reads", null, null, null), 200).data().path("counted").asBoolean()).isTrue();
        assertThat(revision(current(aId))).as("visitor reads do not create editorial conflicts").isEqualTo(beforeVisitorRead);
        assertThat(expect(request(jarA, "POST", "/contents/" + aId + "/reads", null, null, null), 200).data().path("counted").asBoolean()).isFalse();
        assertThat(current(aId).path("readCount").asLong()).isEqualTo(1);
        String before = revision(current(aId));
        expect(request(administrator, "POST", "/contents/" + aId + "/reads", null, null, null), 200);
        assertThat(revision(current(aId))).as("administrator reads do not change editorial revision").isEqualTo(before);
        get(administrator, "/admin/media");
        ObjectNode media = get(administrator, "/admin/media/" + firstMedia);
        expect(request(administrator, "PATCH", "/admin/media/" + firstMedia, object().put("description", "acceptance fixture description"), revision(media), null), 200);
        String spare = upload("fixture-unused.pdf", "application/pdf", pdf("UNUSED"));
        expect(request(administrator, "DELETE", "/admin/media/" + spare, object(), revision(get(administrator, "/admin/media/" + spare)), null), 204);
        protect(current(aId), CONTENT_PASSWORD + "-changed");
        expect(request(jarA, "GET", "/media/" + firstMedia + "/file?contentId=" + aId, null, null, null), 403);
    }

    @Order(4) @Test void organizationAndPublicProfileRespectVisibilityAndResumeSwitch() throws Exception {
        Map<String,ObjectNode> taxonomy = new LinkedHashMap<>();
        for (String kind : List.of("categories", "tags")) {
            get(administrator, "/admin/" + kind);
            ObjectNode row = expect(request(administrator, "POST", "/admin/" + kind, object().put("name", "Fixture " + kind), null, UUID.randomUUID().toString()), 201).data();
            String id = row.path("id").asText();
            row = expect(request(administrator, "PATCH", "/admin/" + kind + "/" + id, object().put("name", "Fixture renamed " + kind), revision(row), null), 200).data(); taxonomy.put(kind,row);
        }
        ObjectNode content = create("article", "FIXTURE_ORGANIZED_PUBLIC"); String id = content.path("id").asText();
        ObjectNode patch = object(); patch.putObject("workingCopy").put("categoryId", taxonomy.get("categories").path("id").asText()).putArray("tagIds").add(taxonomy.get("tags").path("id").asText());
        content = expect(request(administrator, "PATCH", "/admin/contents/" + id, patch, revision(content), null), 200).data(); content = publish(content);
        get(anonymous, "/categories"); get(anonymous, "/tags");
        ObjectNode curation = get(administrator, "/admin/curation"); ObjectNode ordering = object(); ordering.putArray("featuredIds").add(id); ordering.putObject("pinnedByType").putArray("article").add(id); ((ObjectNode)ordering.path("pinnedByType")).putArray("note"); ((ObjectNode)ordering.path("pinnedByType")).putArray("project");
        expect(request(administrator, "PUT", "/admin/curation", ordering, revision(curation), null), 200);
        get(administrator, "/admin/series");
        ObjectNode series = expect(request(administrator, "POST", "/admin/series", object().put("name", "Fixture mixed series").put("visible", true), null, UUID.randomUUID().toString()), 201).data(); String seriesId = series.path("id").asText();
        ObjectNode members = object(); members.putArray("contentIds").add(id);
        series = expect(request(administrator, "PUT", "/admin/series/" + seriesId + "/members", members, revision(series), null), 200).data();
        get(administrator, "/admin/series/" + seriesId); get(anonymous, "/series"); get(anonymous, "/series/" + seriesId);
        get(anonymous, "/contents/" + id + "/navigation?seriesId=" + seriesId);
        series = expect(request(administrator, "PATCH", "/admin/series/" + seriesId, object().put("visible", false), revision(series), null), 200).data();
        expect(request(anonymous, "GET", "/series/" + seriesId, null, null, null), 404);
        expect(request(administrator, "DELETE", "/admin/series/" + seriesId, null, revision(series), null), 204);
        String resume = upload("fixture-resume.pdf", "application/pdf", pdf("RESUME_FIXTURE"));
        ObjectNode profile = get(administrator, "/admin/profile"); ObjectNode profilePatch = object();
        ObjectNode fields = profilePatch.putObject("fields").put("nickname", "Visible fixture").put("bio", "HIDDEN_PROFILE_CANARY");
        fields.putArray("contacts").addObject().put("label", "hidden").put("value", "HIDDEN_CONTACT_CANARY").put("visible", false);
        fields.withArray("contacts").addObject().put("label", "public").put("value", "public-fixture@example.invalid").put("visible", true);
        profilePatch.putObject("visibility").put("nickname", true).put("bio", false).put("contacts", true).put("experiences", true);
        profilePatch.putArray("experiences").addObject().put("type", "education").put("organization", "HIDDEN_EXPERIENCE_CANARY").put("visible", false);
        profilePatch.putObject("resume").put("mediaId", resume).put("downloadEnabled", false);
        profile = expect(request(administrator, "PATCH", "/admin/profile", profilePatch, revision(profile), null), 200).data();
        absent(get(anonymous, "/profile").toString(), "HIDDEN_PROFILE_CANARY", "HIDDEN_CONTACT_CANARY", "HIDDEN_EXPERIENCE_CANARY");
        expect(request(anonymous, "GET", "/resume/download", null, null, null), 404);
        ObjectNode enable = object(); enable.putObject("resume").put("downloadEnabled", true);
        Reply needsConfirmation = expect(request(administrator, "PATCH", "/admin/profile", enable, revision(profile), null), 409);
        assertThat(needsConfirmation.json().path("error").path("fields").path("media").isArray()).isTrue();
        assertThat(revision(get(administrator, "/admin/profile"))).isEqualTo(revision(profile));
        enable.putArray("confirmPublicMediaIds").add(resume);
        profile = expect(request(administrator, "PATCH", "/admin/profile", enable, revision(profile), null), 200).data();
        assertThat(expect(request(anonymous, "GET", "/resume/download", null, null, null), 200).bytes()).isEqualTo(pdf("RESUME_FIXTURE"));
        ObjectNode disable = object(); disable.putObject("resume").put("downloadEnabled", false);
        expect(request(administrator, "PATCH", "/admin/profile", disable, revision(profile), null), 200);
        expect(request(anonymous, "GET", "/resume/download", null, null, null), 404);
        expect(request(anonymous, "GET", "/media/" + resume + "/file", null, null, null), 403);
        ObjectNode draft = create("article", "HOME_DRAFT_CANARY");
        ObjectNode site = get(administrator, "/admin/site"); ObjectNode sitePatch = object().put("name", "Acceptance fixture site");
        sitePatch.putArray("navigation").addObject().put("label", "Fixture").put("url", "https://example.invalid");
        sitePatch.putArray("homeSections").addObject().put("id", "articles").put("enabled", true).putArray("contentIds").add(id).add(draft.path("id").asText());
        expect(request(administrator, "PATCH", "/admin/site", sitePatch, revision(site), null), 200);
        absent(get(anonymous, "/site").toString(), draft.path("id").asText(), "HOME_DRAFT_CANARY", "contentIds");
        patch = object(); ObjectNode clear = patch.putObject("workingCopy"); clear.putNull("categoryId"); clear.putArray("tagIds");
        content = expect(request(administrator, "PATCH", "/admin/contents/" + id, patch, revision(current(id)), null), 200).data(); publish(content);
        for (String kind : taxonomy.keySet()) { ObjectNode row = taxonomy.get(kind); expect(request(administrator, "DELETE", "/admin/" + kind + "/" + row.path("id").asText(), null, revision(row), null), 204); }
    }

    @Order(5) @Test void exportZipAndActualIsolatedRestorePreserveCurrentAdministratorAndRevokeCredentials() throws Exception {
        String media = upload("fixture-backup.pdf", "application/pdf", pdf("BACKUP_FIXTURE_BYTES"));
        ObjectNode content = create("article", "RESTORE_SNAPSHOT_CANARY [file](media:" + media + ")"); content = publish(protect(content, CONTENT_PASSWORD)); String id = content.path("id").asText();
        ObjectNode site = get(administrator, "/admin/site"); expect(request(administrator, "PATCH", "/admin/site", object().put("name", "BEFORE_RESTORE_FIXTURE"), revision(site), null), 200);
        Object service = context.getBean("operationsService");
        Document backup = (Document) service.getClass().getMethod("backupNow", String.class).invoke(service, "acceptance-fixture");
        assertThat(backup.data().path("status").asText()).isEqualTo("succeeded");
        assertThat(get(administrator, "/admin/backups").path("items").toString().contains(backup.id())).isTrue();
        String oldRevision = revision(content);
        content = protect(current(id), CONTENT_PASSWORD + "-after-backup");
        var originalFile = ROOT.resolve("runtime/uploads").resolve(media).resolve("original").normalize();
        assertThat(originalFile.startsWith(ROOT)).as("mutation stays inside the owned fixture root").isTrue();
        assertThat(Files.isSymbolicLink(originalFile)).isFalse();
        Files.write(originalFile, pdf("MUTATE_FIXTURE_BYTES"));
        ObjectNode changed = object(); changed.putObject("workingCopy").put("bodyMarkdown", "RESTORE_AFTER_CANARY [file](media:" + media + ")");
        content = expect(request(administrator, "PATCH", "/admin/contents/" + id, changed, revision(content), null), 200).data(); content = publish(content);
        ObjectNode export = object().put("includeMedia", true); export.putArray("contentIds").add(id);
        String exportId = expect(request(administrator, "POST", "/admin/exports", export, null, UUID.randomUUID().toString()), 202).data().path("operationId").asText();
        awaitOperation(administrator, exportId);
        expect(request(anonymous, "GET", "/admin/exports/" + exportId + "/download", null, null, null), 401);
        Reply zip = expect(request(administrator, "GET", "/admin/exports/" + exportId + "/download", null, null, null), 200);
        Map<String,byte[]> entries = unzip(zip.bytes());
        assertThat(JSON.readTree(entries.get("export-manifest.json")).path("missingMediaIds").size()).isZero();
        assertThat(JSON.readTree(entries.get("contents/" + id + ".json")).path("exportedVersion").asText()).isEqualTo("workingCopy");
        assertThat(entries.containsKey("contents/" + id + ".md")).isTrue();
        assertThat(entries.get("media/" + media + "/original")).isEqualTo(pdf("MUTATE_FIXTURE_BYTES"));
        assertThat(new String(entries.get("contents/" + id + ".md"), StandardCharsets.UTF_8).contains("RESTORE_AFTER_CANARY")).isTrue();
        for (byte[] bytes : entries.values()) absent(new String(bytes, StandardCharsets.UTF_8), CONTENT_PASSWORD, ADMIN_PASSWORD, "passwordHash", "csrfToken", "sessionToken");
        Actor unlocked = new Actor(); expect(request(unlocked, "POST", "/contents/" + id + "/unlock", object().put("password", CONTENT_PASSWORD + "-after-backup"), null, null), 200);
        String newAdminPassword = ADMIN_PASSWORD + "-retained";
        expect(request(administrator, "PUT", "/admin/password", object().put("currentPassword", ADMIN_PASSWORD).put("newPassword", newAdminPassword), null, null), 200);
        administrator = login(newAdminPassword); administrator.password = newAdminPassword;
        String checkPath = "/admin/backups/" + backup.id() + "/restore-check";
        expect(request(administrator, "POST", checkPath, object().put("currentPassword", "incorrect-fixture"), null, null), 403);
        ObjectNode check = expect(request(administrator, "POST", checkPath, object().put("currentPassword", newAdminPassword), null, null), 200).data();
        site = get(administrator, "/admin/site"); expect(request(administrator, "PATCH", "/admin/site", object().put("name", "AFTER_RESTORE_FIXTURE"), revision(site), null), 200);
        ObjectNode confirmation = object().put("confirmationToken", check.path("confirmationToken").asText()).put("confirmOverwrite", true);
        expect(request(administrator, "POST", "/admin/backups/" + backup.id() + "/restore", confirmation, check.path("currentDataRevision").asText(), UUID.randomUUID().toString()), 409);
        assertThat(get(anonymous, "/site").path("name").asText()).isEqualTo("AFTER_RESTORE_FIXTURE");
        check = expect(request(administrator, "POST", checkPath, object().put("currentPassword", newAdminPassword), null, null), 200).data();
        confirmation.put("confirmationToken", check.path("confirmationToken").asText());
        String restoreId = expect(request(administrator, "POST", "/admin/backups/" + backup.id() + "/restore", confirmation, check.path("currentDataRevision").asText(), UUID.randomUUID().toString()), 202).data().path("operationId").asText();
        awaitOperation(administrator, restoreId);
        expect(request(administrator, "GET", "/admin/session", null, null, null), 401);
        administrator = login(newAdminPassword);
        expect(request(new Actor(), "POST", "/admin/session", object().put("username", "acceptance-admin").put("password", ADMIN_PASSWORD), null, null), 401);
        assertThat(get(anonymous, "/site").path("name").asText()).isEqualTo("BEFORE_RESTORE_FIXTURE");
        expect(request(unlocked, "GET", "/contents/" + id + "/body", null, null, null), 403);
        expect(request(unlocked, "POST", "/contents/" + id + "/unlock", object().put("password", CONTENT_PASSWORD + "-after-backup"), null, null), 403);
        expect(request(unlocked, "POST", "/contents/" + id + "/unlock", object().put("password", CONTENT_PASSWORD), null, null), 200);
        assertThat(get(unlocked, "/contents/" + id + "/body").path("bodyMarkdown").asText().contains("RESTORE_SNAPSHOT_CANARY")).isTrue();
        assertThat(expect(request(unlocked, "GET", "/media/" + media + "/file?contentId=" + id, null, null, null), 200).bytes()).isEqualTo(pdf("BACKUP_FIXTURE_BYTES"));
        expect(request(administrator, "PATCH", "/admin/contents/" + id, changed, oldRevision, null), 409);
        expect(request(administrator, "POST", "/admin/backups/" + backup.id() + "/restore", confirmation, check.path("currentDataRevision").asText(), UUID.randomUUID().toString()), 422);
        Reply audit = expect(request(administrator, "GET", "/admin/audit-logs", null, null, null), 200);
        absent(audit.text(), ADMIN_PASSWORD, newAdminPassword, CONTENT_PASSWORD, "RESTORE_SNAPSHOT_CANARY", "RESTORE_AFTER_CANARY", "passwordHash", "csrfToken");
    }
    static byte[] png() throws IOException {
        BufferedImage image = new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB);
        for (int x=0;x<8;x++) for (int y=0;y<8;y++) image.setRGB(x,y,(x*31<<16)|(y*31<<8));
        var output = new ByteArrayOutputStream(); ImageIO.write(image, "png", output); return output.toByteArray();
    }
    static byte[] pdf(String marker) { return ("%PDF-1.4\n% Acceptance fixture " + marker + "\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n").getBytes(StandardCharsets.UTF_8); }
    static Map<String,byte[]> unzip(byte[] bytes) throws IOException {
        Map<String,byte[]> result = new LinkedHashMap<>();
        try (var input = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            for (var entry=input.getNextEntry(); entry!=null; entry=input.getNextEntry()) {
                assertThat(entry.getName().startsWith("/") || entry.getName().contains("..") || entry.getName().contains("\\")).as("safe archive path").isFalse();
                result.put(entry.getName(), input.readAllBytes());
            }
        }
        return result;
    }
}
