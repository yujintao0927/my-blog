package com.myblog.content;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.Document;
import com.myblog.core.DocumentStore;
import com.myblog.core.ContentMediaPolicy;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import jakarta.servlet.http.Cookie;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.*;

/** Real MySQL persistence and row locks; media file behavior belongs to media's suite. */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties="blog.content.scheduler-enabled=false")
@EnabledIfEnvironmentVariable(named = "BLOG_TEST_DB_URL", matches = ".+")
class ContentLifecycleIT extends com.myblog.core.MySqlIntegrationSupport {
    @Autowired ContentService contents;
    @Autowired DocumentStore store;
    @Autowired ObjectMapper json;
    @Autowired MutableClock clock;
    @Autowired TestMediaPolicy testMedia;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    @Test void autosaveNeverReplacesLiveAndOldRevisionCannotPublish() {
        Document draft = create("article", "original");
        Document live = publish(draft);
        Document saved = contents.save(live.id(), live.revision(), object("workingCopy", object("bodyMarkdown", "unpublished")));
        assertThat(contents.body(live.id(), request()).path("bodyMarkdown").asText()).isEqualTo("original");
        assertThatThrownBy(() -> contents.publish(live.id(), live.revision(), object("revision", live.revision())));
        assertThat(contents.versions(live.id())).hasSize(1);
        Document updated = publish(saved);
        assertThat(contents.body(updated.id(), request()).path("bodyMarkdown").asText()).isEqualTo("unpublished");
        assertThat(contents.versions(updated.id())).hasSize(2);
    }

    @Test void historyRetainsThirtyAndRestoreOnlyChangesWorkingCopy() {
        Document doc = publish(create("note", "live"));
        String original = contents.versions(doc.id()).getFirst().id();
        doc = contents.save(doc.id(), doc.revision(), object("workingCopy", object("bodyMarkdown", "saved draft")));
        doc = contents.restoreVersion(doc.id(), original, doc.revision());
        assertThat(contents.body(doc.id(), request()).path("bodyMarkdown").asText()).isEqualTo("live");
        assertThat(doc.data().path("hasUnpublishedChanges").asBoolean()).isTrue();
        for (int i = 0; i < 32; i++) doc = contents.saveVersion(doc.id(), doc.revision(), object());
        assertThat(contents.versions(doc.id())).hasSize(30);
        String contentId = doc.id();
        assertThatThrownBy(() -> contents.version(contentId, original));
    }

    @Test void trashRestoreIsDraftAndDoesNotDeleteMedia() {
        Document media = store.create("media", "m_keep_" + System.nanoTime(), object("status", "ready"));
        Document live = publish(create("note", "plain"));
        Document trashed = contents.trash(live.id(), live.revision());
        assertThatThrownBy(() -> contents.publishedContent(live.id()));
        Document restored = contents.restoreTrash(live.id(), trashed.revision());
        assertThat(restored.data().path("status").asText()).isEqualTo("draft");
        assertThat(restored.data().hasNonNull("liveVersion")).isFalse();
        assertThat(store.find("media", media.id())).isPresent();
        Document again = contents.trash(restored.id(), restored.revision());
        assertThatThrownBy(() -> contents.purge(again.id(), again.revision(), "wrong"));
        contents.purge(again.id(), again.revision(), again.id());
        assertThat(store.find("content", again.id())).isEmpty();
        assertThat(store.find("media", media.id())).isPresent();
    }

    @Test void schedulePausesAfterEditsAndOnlyConfirmedRevisionRuns() {
        Document draft = create("note", "confirmed");
        Document scheduled = contents.putSchedule(draft.id(), draft.revision(),
            object("revision", draft.revision(), "publishAt", clock.instant().plusSeconds(60).toString()));
        Document changed = contents.save(scheduled.id(), scheduled.revision(), object("workingCopy", object("bodyMarkdown", "unconfirmed")));
        assertThat(changed.data().path("schedule").path("status").asText()).isEqualTo("needs_confirmation");
        clock.advance(120);
        contents.runDueTasks();
        assertThatThrownBy(() -> contents.publishedContent(draft.id()));
        Document reset = contents.putSchedule(changed.id(), changed.revision(),
            object("revision", changed.revision(), "publishAt", clock.instant().plusSeconds(60).toString()));
        clock.advance(120);
        contents.runDueTasks();
        assertThat(contents.body(reset.id(), request()).path("bodyMarkdown").asText()).isEqualTo("unconfirmed");
        assertThat(contents.publishedContent(reset.id()).data().path("schedule").path("status").asText()).isEqualTo("succeeded");
    }

    @Test void twoPublishersUsingSameRevisionOnlyOneWins() throws Exception {
        Document draft = create("note", "concurrent");
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = executor.submit(() -> attemptPublish(draft));
            var second = executor.submit(() -> attemptPublish(draft));
            assertThat(java.util.List.of(first.get(), second.get())).containsExactlyInAnyOrder(true, false);
        }
        assertThat(contents.versions(draft.id())).hasSize(1);
    }

    @Test void aliasesResolveStraightToNewestAndRemainReserved() {
        Document live = publish(create("note", "links"));
        String old = live.data().path("slug").asText();
        Document renamed = contents.links(live.id(), live.revision(), "new-" + live.id());
        Document newest = contents.links(live.id(), renamed.revision(), "final-" + live.id());
        assertThat(contents.resolve(old).path("canonicalUrl").asText()).isEqualTo("/c/final-" + live.id());
        Document other = publish(create("note", "other"));
        assertThatThrownBy(() -> contents.links(other.id(), other.revision(), old));
        assertThat(newest.data().path("aliases")).hasSize(2);
    }

    @Test void cookieIsSingleContentAndRevokedByPasswordChangeOrGlobalRevocation() {
        Document doc = create("note", "protected body");
        doc = contents.access(doc.id(), doc.revision(), object("mode", "password", "password", "content-password-123"));
        doc = publish(doc);
        MockHttpServletResponse response = new MockHttpServletResponse();
        contents.unlock(doc.id(), "content-password-123", request(), response);
        String cookie = response.getHeader("Set-Cookie").split(";", 2)[0];
        MockHttpServletRequest unlocked = request();
        unlocked.setCookies(new Cookie(cookie.split("=", 2)[0], cookie.split("=", 2)[1]));
        assertThat(contents.body(doc.id(), unlocked).path("bodyMarkdown").asText()).isEqualTo("protected body");
        Document other = create("note", "other protected");
        other = contents.access(other.id(), other.revision(), object("mode", "password", "password", "content-password-123"));
        other = publish(other);
        String otherId = other.id();
        assertThatThrownBy(() -> contents.body(otherId, unlocked));
        Document changed = contents.access(doc.id(), doc.revision(), object("mode", "password", "password", "replacement-password-456"));
        assertThat(contents.canRead(changed, unlocked)).isFalse();
        MockHttpServletResponse secondResponse = new MockHttpServletResponse();
        contents.unlock(changed.id(), "replacement-password-456", request(), secondResponse);
        String secondCookie = secondResponse.getHeader("Set-Cookie").split(";", 2)[0];
        unlocked.setCookies(new Cookie(secondCookie.split("=", 2)[0], secondCookie.split("=", 2)[1]));
        assertThat(contents.canRead(changed, unlocked)).isTrue();
        contents.revokeAllCredentials();
        assertThat(contents.canRead(changed, unlocked)).isFalse();
    }

    @Test void readsAreDeduplicatedForThirtyMinutesAndProtectedBodyRequiresUnlock() {
        Document doc = publish(create("note", "readable"));
        MockHttpServletResponse response = new MockHttpServletResponse();
        assertThat(contents.read(doc.id(), request(), response).path("counted").asBoolean()).isTrue();
        String cookie = response.getHeader("Set-Cookie").split(";", 2)[0];
        MockHttpServletRequest browser = request();
        browser.setCookies(new Cookie(cookie.split("=", 2)[0], cookie.split("=", 2)[1]));
        assertThat(contents.read(doc.id(), browser, new MockHttpServletResponse()).path("counted").asBoolean()).isFalse();
        clock.advance(1801);
        assertThat(contents.read(doc.id(), browser, new MockHttpServletResponse()).path("counted").asBoolean()).isTrue();
        Document current = contents.publishedContent(doc.id());
        Document protectedDoc = contents.access(current.id(), current.revision(),
            object("mode", "password", "password", "content-password-123", "confirmPreviouslyPublic", true));
        assertThatThrownBy(() -> contents.read(protectedDoc.id(), browser, new MockHttpServletResponse()));
    }

    @Test void trashExpiresAtThirtyDaysWithoutDeletingSharedFiles() {
        Document doc = publish(create("note", "expire"));
        doc = contents.trash(doc.id(), doc.revision());
        String contentId = doc.id();
        clock.advance(30L * 24 * 3600);
        contents.runDueTasks();
        assertThat(store.find("content", doc.id())).isEmpty();
        assertThat(store.list("content-version").stream().filter(v -> v.data().path("contentId").asText().equals(contentId))).isEmpty();
    }

    @Test void missedScheduleWindowIsFailureAndRetryRunsImmediately() {
        Document draft = create("note", "late schedule");
        Document pending = contents.putSchedule(draft.id(), draft.revision(), object("publishAt", clock.instant().plusSeconds(60).toString()));
        clock.advance(361);
        contents.runDueTasks();
        Document failed = contents.editableDocument(pending.id());
        assertThat(failed.data().path("schedule").path("lastError").asText()).isEqualTo("SCHEDULE_MISSED_WINDOW");
        assertThat(failed.data().hasNonNull("liveVersion")).isFalse();
        Document retry = contents.retrySchedule(failed.id(), failed.revision(), object("revision", failed.revision()));
        contents.runDueTasks();
        assertThat(contents.publishedContent(retry.id()).data().path("schedule").path("status").asText()).isEqualTo("succeeded");
    }

    @Test void postPublicationMediaFailureRollsBackSnapshotRevisionHistoryAndAudit() {
        Document doc = create("note", "rollback");
        int audits = store.list("audit").size();
        testMedia.failExposure = true;
        try { assertThatThrownBy(() -> publish(doc)).hasMessage("media unavailable"); }
        finally { testMedia.failExposure = false; }
        assertThat(contents.editableDocument(doc.id()).revision()).isEqualTo(doc.revision());
        assertThat(contents.editableDocument(doc.id()).data().hasNonNull("liveVersion")).isFalse();
        assertThat(contents.versions(doc.id())).isEmpty();
        assertThat(store.list("audit")).hasSize(audits);
    }

    @Test void publicHttpProjectionFeedAndNavigationNeverContainDraftOrProtectedBody() throws Exception {
        String marker = "public-" + System.nanoTime();
        Document doc = contents.create(object("type", "article", "workingCopy", object("title", marker,
            "bodyMarkdown", "protected-body-never-export", "summary", "hidden-summary", "summaryPublic", false)));
        doc = contents.access(doc.id(), doc.revision(), object("mode", "password", "password", "content-password-123"));
        doc = publish(doc);
        contents.save(doc.id(), doc.revision(), object("workingCopy", object("title", "draft-only-title")));
        java.net.http.HttpClient http = java.net.http.HttpClient.newHttpClient();
        for (String path : java.util.List.of("/api/v1/contents?q=" + marker, "/api/v1/contents/" + doc.id(),
            "/api/v1/contents/" + doc.id() + "/navigation", "/rss.xml", "/sitemap.xml", "/c/" + doc.data().path("slug").asText())) {
            var response = http.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:" + port + path)).GET().build(), java.net.http.HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).as(path).isEqualTo(200);
            assertThat(response.body()).doesNotContain("protected-body-never-export", "hidden-summary", "draft-only-title", "passwordHash", "passwordGeneration");
        }
        var list = http.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:" + port + "/api/v1/contents?q=protected-body-never-export")).GET().build(), java.net.http.HttpResponse.BodyHandlers.ofString());
        assertThat(json.readTree(list.body()).path("data").path("items")).isEmpty();
    }

    @Test void doubleScheduleExecutorsCreateOneLiveVersion() throws Exception {
        Document doc = create("note", "schedule race");
        contents.putSchedule(doc.id(), doc.revision(), object("publishAt", clock.instant().plusSeconds(1).toString()));
        clock.advance(2);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var one = executor.submit(() -> contents.runDueTasks());
            var two = executor.submit(() -> contents.runDueTasks());
            one.get(); two.get();
        }
        assertThat(contents.versions(doc.id())).hasSize(1);
    }

    @Test void searchOnlyMatchesTheDisplayedProjectNameNotItsHiddenTitle() {
        Document project = contents.create(object("type", "project", "workingCopy", object("title", "hidden-project-title-unique",
            "project", object("name", "Visible project name", "oneLineIntro", "A description"))));
        project = contents.access(project.id(), project.revision(), object("mode", "password", "password", "content-password-123"));
        publish(project);
        MockHttpServletRequest query = request(); query.setParameter("q", "hidden-project-title-unique");
        ContentQueries queries = new ContentQueries(store, contents, "http://127.0.0.1:8080");
        assertThat(queries.list(query, false, false).path("data").path("items")).isEmpty();
    }

    @Test void unlockExpiresExactlySevenDaysAndRateLimitPersistsFailures() {
        Document doc = create("note", "password time");
        doc = contents.access(doc.id(), doc.revision(), object("mode", "password", "password", "content-password-123"));
        doc = publish(doc);
        MockHttpServletResponse response = new MockHttpServletResponse(); contents.unlock(doc.id(), "content-password-123", request(), response);
        String raw = response.getHeader("Set-Cookie").split(";", 2)[0]; MockHttpServletRequest browser = request();
        browser.setCookies(new Cookie(raw.split("=", 2)[0], raw.split("=", 2)[1]));
        clock.advance(604799); assertThat(contents.canRead(doc, browser)).isTrue();
        clock.advance(1); assertThat(contents.canRead(doc, browser)).isFalse();
        String id = doc.id();
        for (int i = 0; i < 5; i++) assertThatThrownBy(() -> contents.unlock(id, "wrong", request(), new MockHttpServletResponse())).isInstanceOfSatisfying(com.myblog.core.ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(403));
        assertThatThrownBy(() -> contents.unlock(id, "content-password-123", request(), new MockHttpServletResponse())).isInstanceOfSatisfying(com.myblog.core.ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(429));
    }

    @Test void changedMediaInvalidatesScheduledConfirmationWithoutPublishing() {
        String mediaId = "m_schedule_" + System.nanoTime();
        Document media = store.create("media", mediaId, object("status", "ready", "mime", "image/png", "everPublic", false));
        Document doc = contents.create(object("type", "note", "workingCopy", object("bodyMarkdown", "![image](media:" + mediaId + ")")));
        contents.putSchedule(doc.id(), doc.revision(), object("publishAt", clock.instant().plusSeconds(1).toString(), "confirmPublicMediaIds", java.util.List.of(mediaId)));
        store.update("media", media.id(), media.revision(), media.data().deepCopy().put("everPublic", true));
        clock.advance(2); contents.runDueTasks();
        Document result = contents.editableDocument(doc.id());
        assertThat(result.data().path("schedule").path("status").asText()).isEqualTo("failed");
        assertThat(result.data().path("schedule").path("lastError").asText()).isEqualTo("MEDIA_CONFIRMATION_CHANGED");
        assertThat(result.data().hasNonNull("liveVersion")).isFalse();
    }

    @Test void patchPreservesOmittedNestedProjectFieldsAndNullClearsOnlyTheNamedField() {
        Document doc = contents.create(object("type", "project", "workingCopy", object("project", object("name", "Original",
            "resultMarkdown", "Keep this result", "sourceUrl", "https://example.com/source"))));
        ObjectNode projectPatch = object("name", "New name"); projectPatch.putNull("sourceUrl");
        assertThatCode(() -> contents.save(doc.id(), doc.revision(), object("workingCopy", object("project", projectPatch)))).doesNotThrowAnyException();
        Document saved = contents.editableDocument(doc.id());
        assertThat(saved.data().path("workingCopy").path("project").path("name").asText()).isEqualTo("New name");
        assertThat(saved.data().path("workingCopy").path("project").path("resultMarkdown").asText()).isEqualTo("Keep this result");
        assertThat(saved.data().path("workingCopy").path("project").has("sourceUrl")).isFalse();
    }

    @Test void concurrentReaderCountsAndEditorSavePreserveBothCountAndEditingRevision() throws Exception {
        Document live = publish(create("note", "live before counting"));
        var start = new java.util.concurrent.CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var readers = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
            for (int i = 0; i < 8; i++) readers.add(executor.submit(() -> {
                start.await();
                return contents.read(live.id(), request(), new MockHttpServletResponse()).path("counted").asBoolean();
            }));
            var editor = executor.submit(() -> {
                start.await();
                return contents.save(live.id(), live.revision(), object("workingCopy", object("bodyMarkdown", "draft alongside views")));
            });
            start.countDown();
            for (var reader : readers) assertThat(reader.get()).isTrue();
            Document saved = editor.get();
            Document current = contents.editableDocument(live.id());
            assertThat(current.revision()).isEqualTo(saved.revision()).isEqualTo("r" + (live.version() + 1));
            assertThat(current.data().path("readCount").asLong()).isEqualTo(8);
            assertThat(current.data().path("workingCopy").path("bodyMarkdown").asText()).isEqualTo("draft alongside views");
            assertThat(contents.body(live.id(), request()).path("bodyMarkdown").asText()).isEqualTo("live before counting");
        }
    }

    private boolean attemptPublish(Document doc) {
        try { publish(doc); return true; } catch (RuntimeException conflict) { return false; }
    }
    private Document create(String type, String body) {
        return contents.create(object("type", type, "workingCopy", object("title", "Title", "bodyMarkdown", body)));
    }
    private Document publish(Document doc) { return contents.publish(doc.id(), doc.revision(), object("revision", doc.revision())); }
    private MockHttpServletRequest request() { MockHttpServletRequest request = new MockHttpServletRequest(); request.addHeader("Origin", "http://127.0.0.1:8080"); return request; }
    private ObjectNode object(Object... pairs) {
        ObjectNode result = json.createObjectNode();
        for (int i = 0; i < pairs.length; i += 2) result.set(pairs[i].toString(), json.valueToTree(pairs[i+1]));
        return result;
    }
    @TestConfiguration static class Dependencies {
        @Bean @Primary MutableClock testContentClock() { return new MutableClock(); }
        @Bean @Primary TestMediaPolicy contentTestMediaPolicy() { return new TestMediaPolicy(); }
    }
    static class TestMediaPolicy implements ContentMediaPolicy {
        boolean failExposure;
        public void validateReferences(ObjectNode version) { }
        public void preflightContent(String id, ObjectNode version, String access, Set<String> confirmed) { }
        public void recordPublicExposure(Set<String> ids) { if (failExposure) throw new com.myblog.core.ApiException(503, "TEMPORARILY_UNAVAILABLE", "media unavailable"); }
    }
    static class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-07T10:00:00Z");
        synchronized void advance(long seconds) { now = now.plusSeconds(seconds); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public synchronized Instant instant() { return now; }
    }
}
