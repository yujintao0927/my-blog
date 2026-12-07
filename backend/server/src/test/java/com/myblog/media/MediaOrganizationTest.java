package com.myblog.media;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.organization.OrganizationService;
import com.myblog.profile.ProfileService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockHttpServletRequest;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@org.springframework.context.annotation.Import(MediaOrganizationTest.AuditFailureConfig.class)
class MediaOrganizationTest extends MySqlIntegrationSupport {
    static final java.nio.file.Path TEST_DATA = MediaTestStorage.root();
    @org.springframework.test.context.DynamicPropertySource
    static void mediaData(org.springframework.test.context.DynamicPropertyRegistry properties) { properties.add("blog.data-dir", () -> TEST_DATA.toString()); }
    @Autowired ControlledAudit audit;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @org.junit.jupiter.api.AfterEach void resetAuditFailure() {
        audit.failAction = null;
        // Deliberately partial content fixtures exercise media references only. They must not
        // survive Surefire into real content/RSS integration tests in the same owned database.
        jdbc.update("DELETE FROM blog_documents");
    }
    @org.springframework.boot.test.context.TestConfiguration
    static class AuditFailureConfig {
        @org.springframework.context.annotation.Bean @org.springframework.context.annotation.Primary
        ControlledAudit controlledAudit(DatabaseAuditSink real) { return new ControlledAudit(real); }
    }
    static class ControlledAudit implements AuditSink {
        final DatabaseAuditSink real;
        volatile String failAction;
        ControlledAudit(DatabaseAuditSink real) { this.real = real; }
        public void record(String action, String id, String result, ObjectNode details) {
            if (action.equals(failAction)) throw new IllegalStateException("audit unavailable");
            real.record(action, id, result, details);
        }
    }
    @Autowired MediaService media;
    @Autowired MediaVisibilityService visibility;
    @Autowired DocumentStore store;
    @Autowired OrganizationService organization;
    @Autowired ProfileService profile;

    ObjectNode json(String value) throws Exception {
        return (ObjectNode) new com.fasterxml.jackson.databind.ObjectMapper().readTree(value);
    }
    String upload() {
        return media.upload(new MockMultipartFile("file", "resume.pdf", "application/pdf", "%PDF-1.4\nbody\n%%EOF".getBytes()), "private").path("id").asText();
    }
    @Test void uploadIsPrivateAndSpoofedMimeCannotPublish() {
        String id = upload();
        assertEquals("private", media.admin(id).path("visibility").asText());
        assertThrows(ApiException.class, () -> media.upload(new MockMultipartFile("file", "x.png", "image/png", "<svg/>".getBytes()), ""));
    }
    @Test void preflightHasNoPersistenceSideEffectsAndProvidesActualReason() throws Exception {
        String id = upload();
        ObjectNode version = json("{\"bodyMarkdown\":\"media:" + id + "\"}");
        assertThrows(ApiException.class, () -> media.preflightContent("c_actual", version, "public", Set.of()));
        media.preflightContent("c_actual", version, "public", Set.of(id));
        assertFalse(store.find("media", id).orElseThrow().data().path("everPublic").asBoolean());
        assertEquals("private", media.admin(id).path("visibility").asText());
    }
    @Test void workingCopyAndForgedContextDoNotAuthorizeBytes() throws Exception {
        String id = upload();
        ObjectNode content = json("{\"status\":\"published\",\"accessMode\":\"password\",\"workingCopy\":{\"bodyMarkdown\":\"media:" + id + "\"},\"liveVersion\":{\"bodyMarkdown\":\"old\"}}");
        store.create("content", Jsons.id("c_"), content);
        assertEquals("private", media.admin(id).path("visibility").asText());
        assertThrows(ApiException.class, () -> media.file(id, "original", "c_forged", new MockHttpServletRequest()));
    }
    @Test void currentLiveCoverIsPublicAndWithdrawRemovesExposure() throws Exception {
        String id = upload();
        ObjectNode content = json("{\"status\":\"published\",\"accessMode\":\"password\",\"liveVersion\":{\"coverMediaId\":\"" + id + "\"}}");
        Document doc = store.create("content", Jsons.id("c_"), content);
        assertEquals("public", media.admin(id).path("visibility").asText());
        assertTrue(media.file(id, "original", "c_forged", new MockHttpServletRequest()).bytes().length > 0);
        content.put("status", "withdrawn");
        store.update("content", doc.id(), doc.revision(), content);
        assertThrows(ApiException.class, () -> media.file(id, "original", null, new MockHttpServletRequest()));
    }
    @Test void referencesPreventDeletionAndConfirmationMustMatchFile() throws Exception {
        String id = upload();
        store.create("content", Jsons.id("c_"), json("{\"status\":\"draft\",\"workingCopy\":{\"bodyMarkdown\":\"media:" + id + "\"}}"));
        String rev = media.admin(id).path("revision").asText();
        assertThrows(ApiException.class, () -> media.delete(id, rev, Jsons.object()));
        assertThrows(ApiException.class, () -> media.delete(id, rev, json("{\"confirmReferenced\":true,\"confirmation\":{\"mediaId\":\"wrong\"}}")));
        assertNotNull(media.admin(id));
    }
    @Test void categoryDeletionCannotSilentlyBreakWorkingCopy() throws Exception {
        ObjectNode cat = organization.createTaxonomy("category", json("{\"name\":\"Unique " + UUID.randomUUID() + "\"}"));
        store.create("content", Jsons.id("c_"), json("{\"status\":\"draft\",\"workingCopy\":{\"categoryId\":\"" + cat.path("id").asText() + "\"}}"));
        assertThrows(ApiException.class, () -> organization.deleteTaxonomy("category", cat.path("id").asText(), cat.path("revision").asText()));
    }
    @Test void profileVisibilityFiltersIndividualItemsAndNeverLeaksSettings() throws Exception {
        ObjectNode current = profile.adminProfile();
        profile.updateProfile(current.path("revision").asText(), json("{\"fields\":{\"nickname\":\"secret\",\"contacts\":[{\"label\":\"yes\",\"value\":\"ok\",\"visible\":true},{\"label\":\"no\",\"value\":\"hidden\",\"visible\":false}]},\"visibility\":{\"nickname\":false,\"contacts\":true},\"experiences\":[{\"type\":\"work\",\"organization\":\"hidden\",\"visible\":false}]}"));
        ObjectNode result = profile.publicProfile();
        assertFalse(result.has("nickname"));
        assertEquals(1, result.path("contacts").size());
        assertFalse(result.path("contacts").get(0).has("visible"));
        assertEquals(0, result.path("experiences").size());
        assertFalse(result.has("revision"));
    }
    @Test void siteRejectsAlternativeHomeShapeAndUnsafeNavigation() throws Exception {
        String revision = profile.adminSite().path("revision").asText();
        assertThrows(ApiException.class, () -> profile.updateSite(revision, json("{\"homeSections\":[{\"type\":\"projects\",\"enabled\":true,\"projectIds\":[]}]}")));
        assertThrows(ApiException.class, () -> profile.updateSite(revision, json("{\"navigation\":[{\"label\":\"x\",\"url\":\"javascript:alert(1)\"}]}")));
    }
    @Test void confirmedDeleteStillCannotBreakCurrentPublicReferences() throws Exception {
        String id = upload();
        store.create("content", Jsons.id("c_"), json("{\"status\":\"published\",\"accessMode\":\"public\",\"liveVersion\":{\"bodyMarkdown\":\"media:" + id + "\"}}"));
        assertThrows(ApiException.class, () -> media.delete(id, media.admin(id).path("revision").asText(), json("{\"confirmReferenced\":true,\"confirmation\":{\"mediaId\":\"" + id + "\"}}")));
        assertEquals("ready", media.admin(id).path("status").asText());
    }
    @Test void protectedReuseOfPublicFileAlwaysRequiresAcknowledgement() throws Exception {
        String id = upload();
        store.create("content", Jsons.id("c_"), json("{\"status\":\"published\",\"accessMode\":\"public\",\"liveVersion\":{\"bodyMarkdown\":\"media:" + id + "\"}}"));
        assertThrows(ApiException.class, () -> media.preflightContent("c_protected", json("{\"bodyMarkdown\":\"media:" + id + "\"}"), "password", Set.of()));
    }
    @Test void publicExposureCannotBeRecordedOutsideThePublishingTransaction() {
        String id = upload();
        assertThrows(org.springframework.transaction.IllegalTransactionStateException.class, () -> media.recordPublicExposure(Set.of(id)));
        assertFalse(store.find("media", id).orElseThrow().data().path("everPublic").asBoolean());
    }
    @Test void historicalReferencesRequireExplicitDeletionAndRemainVisibleAsMissing() throws Exception {
        String id = upload();
        store.create("content-version", Jsons.id("v_"), json("{\"contentId\":\"c_old\",\"snapshot\":{\"bodyMarkdown\":\"media:" + id + "\"}}"));
        String rev = media.admin(id).path("revision").asText();
        assertThrows(ApiException.class, () -> media.delete(id, rev, Jsons.object()));
        media.delete(id, rev, json("{\"confirmReferenced\":true,\"confirmation\":{\"mediaId\":\"" + id + "\"}}"));
        assertEquals("deleted", media.admin(id).path("status").asText());
        assertEquals("history", media.admin(id).path("references").get(0).path("versionKind").asText());
    }
    @Test void collectionRevisionAdvancesWithoutReplacingResourceRevision() throws Exception {
        String before = organization.taxonomy("tag", true).path("revision").asText();
        ObjectNode first = organization.createTaxonomy("tag", json("{\"name\":\"Tag " + UUID.randomUUID() + "\"}"));
        String after = organization.taxonomy("tag", true).path("revision").asText();
        assertNotEquals(before, after);
        assertEquals("r1", first.path("revision").asText());
        assertEquals(after, first.path("collectionRevision").asText());
        assertThrows(ApiException.class, () -> organization.updateTaxonomy("tag", first.path("id").asText(), after, json("{\"name\":\"stale\"}")));
    }
    @Test void publicTaxonomyReadsLiveVersionOnly() throws Exception {
        ObjectNode category = organization.createTaxonomy("category", json("{\"name\":\"Visible " + UUID.randomUUID() + "\"}"));
        String id = category.path("id").asText();
        ObjectNode data = json("{\"status\":\"published\",\"accessMode\":\"public\",\"workingCopy\":{\"categoryId\":\"" + id + "\"},\"liveVersion\":{}}");
        Document doc = store.create("content", Jsons.id("c_"), data);
        assertFalse(organization.taxonomy("category", false).toString().contains(id));
        data.withObject("liveVersion").put("categoryId", id); store.update("content", doc.id(), doc.revision(), data);
        assertTrue(organization.taxonomy("category", false).toString().contains(id));
    }
    @Test void resumeEnabledRequiresPublicConfirmationAndDisablingRevokesFile() throws Exception {
        String id = upload(); String revision = profile.adminProfile().path("revision").asText();
        ObjectNode input = json("{\"resume\":{\"mediaId\":\"" + id + "\",\"downloadEnabled\":true}}");
        assertThrows(ApiException.class, () -> profile.updateProfile(revision, input));
        input.putArray("confirmPublicMediaIds").add(id);
        ObjectNode saved = profile.updateProfile(revision, input);
        assertEquals("public", media.admin(id).path("visibility").asText());
        assertTrue(store.find("media", id).orElseThrow().data().path("everPublic").asBoolean());
        profile.updateProfile(saved.path("revision").asText(), json("{\"resume\":{\"downloadEnabled\":false}}"));
        assertThrows(ApiException.class, () -> profile.resume(new MockHttpServletRequest()));
        assertThrows(ApiException.class, () -> media.file(id, "original", null, new MockHttpServletRequest()));
        assertTrue(store.find("media", id).orElseThrow().data().path("everPublic").asBoolean());
    }
    @Test void nullConfirmationIsRejectedAsMalformedInsteadOfBecomingAWriteOrServerError() throws Exception {
        String id = upload();
        ApiException error = assertThrows(ApiException.class, () -> media.preflightContent("c_valid", json("{\"bodyMarkdown\":\"media:" + id + "\"}"), "public", null));
        assertEquals(400, error.getStatus());
        assertFalse(store.find("media", id).orElseThrow().data().path("everPublic").asBoolean());
    }
    @Test void imageVariantsPreserveOriginalAndRespectDimensions() throws Exception {
        var image = new java.awt.image.BufferedImage(2200, 1100, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var output = new java.io.ByteArrayOutputStream(); javax.imageio.ImageIO.write(image, "png", output); byte[] bytes = output.toByteArray();
        ObjectNode result = media.upload(new MockMultipartFile("file", "large.png", "image/png", bytes), "original");
        String id = result.path("id").asText();
        assertArrayEquals(bytes, java.nio.file.Files.readAllBytes(TEST_DATA.resolve("uploads").resolve(id).resolve("original")));
        var display = javax.imageio.ImageIO.read(TEST_DATA.resolve("uploads").resolve(id).resolve("display").toFile());
        assertEquals(1920, display.getWidth()); assertEquals(960, display.getHeight());
        var thumbnail = javax.imageio.ImageIO.read(TEST_DATA.resolve("uploads").resolve(id).resolve("thumbnail").toFile());
        assertEquals(320, thumbnail.getWidth()); assertEquals(160, thumbnail.getHeight());
    }
    @Test void mediaLookingTitleOrSummaryIsNotAnActualContentReference() throws Exception {
        String id = upload();
        store.create("content", Jsons.id("c_"), json("{\"status\":\"published\",\"accessMode\":\"public\",\"liveVersion\":{\"title\":\"media:" + id + "\",\"summary\":\"media:" + id + "\",\"bodyMarkdown\":\"No file here\"}}"));
        assertEquals("private", media.admin(id).path("visibility").asText());
        assertEquals(0, media.admin(id).path("references").size());
        assertEquals(403, assertThrows(ApiException.class, () -> media.file(id, "original", null, new MockHttpServletRequest())).getStatus());
    }
    @Test void tombstonedMediaReturnsNotFoundAndMissingRevisionIs428() {
        String id = upload();
        assertEquals(428, assertThrows(ApiException.class, () -> media.delete(id, null, Jsons.object())).getStatus());
        media.delete(id, media.admin(id).path("revision").asText(), Jsons.object());
        assertEquals(404, assertThrows(ApiException.class, () -> media.file(id, "original", null, new MockHttpServletRequest())).getStatus());
    }
    @Test void auditFailureRollsBackProfileAndPublicExposureInTheSameTransaction() throws Exception {
        String id = upload(); ObjectNode before = profile.adminProfile();
        audit.failAction = "profile.update";
        ObjectNode patch = json("{\"resume\":{\"mediaId\":\"" + id + "\",\"downloadEnabled\":true},\"confirmPublicMediaIds\":[\"" + id + "\"]}");
        assertThrows(IllegalStateException.class, () -> profile.updateProfile(before.path("revision").asText(), patch));
        assertEquals(before, profile.adminProfile());
        assertFalse(store.find("media", id).orElseThrow().data().path("everPublic").asBoolean());
        assertEquals("private", media.admin(id).path("visibility").asText());
    }
    @Test void emptyVisibleSeriesHasAnEmptyDirectoryWithoutInventingContent() throws Exception {
        ObjectNode created = organization.createSeries(json("{\"name\":\"Empty " + UUID.randomUUID() + "\",\"visible\":true}"));
        ObjectNode result = organization.publicSeries(created.path("id").asText(), 1, 20, new MockHttpServletRequest());
        assertEquals(0, result.path("data").path("items").size());
        assertEquals(0, result.path("page").path("total").asInt());
    }
    @Test void fileProcessingAndCleanupFailuresRemainVisibleWithoutServingPartialFiles() throws Exception {
        java.nio.file.Path blockedRoot = java.nio.file.Files.createTempFile("my-blog-blocked-media", ".tmp");
        String name = "failed-" + UUID.randomUUID() + ".pdf";
        MediaService blocked = new MediaService(store, visibility, java.time.Clock.systemUTC(), audit, blockedRoot.toString());
        assertEquals(422, assertThrows(ApiException.class, () -> blocked.upload(new MockMultipartFile("file", name, "application/pdf", "%PDF-1.4\n%%EOF".getBytes()), "failure")).getStatus());
        Document failed = store.list("media").stream().filter(d -> name.equals(d.data().path("name").asText())).findFirst().orElseThrow();
        assertEquals("failed", failed.data().path("status").asText()); assertTrue(failed.data().has("lastError")); assertFalse(failed.data().toString().contains(blockedRoot.toString()));
        String id = upload(); java.nio.file.Path directory = TEST_DATA.resolve("uploads").resolve(id);
        java.nio.file.Files.writeString(directory.resolve("unexpected"), "simulated cleanup obstruction");
        assertEquals(500, assertThrows(ApiException.class, () -> media.delete(id, media.admin(id).path("revision").asText(), Jsons.object())).getStatus());
        assertEquals("delete_failed", media.admin(id).path("status").asText());
        assertEquals(404, assertThrows(ApiException.class, () -> media.file(id, "original", null, new MockHttpServletRequest())).getStatus());
        java.nio.file.Files.delete(directory.resolve("unexpected"));
        media.delete(id, media.admin(id).path("revision").asText(), Jsons.object()); assertEquals("deleted", media.admin(id).path("status").asText());
    }
    @Test void auditFailureHappensBeforeDeletingTheOriginalBytes() {
        String id = upload(); audit.failAction = "media.delete";
        assertThrows(IllegalStateException.class, () -> media.delete(id, media.admin(id).path("revision").asText(), Jsons.object()));
        assertEquals("ready", media.admin(id).path("status").asText());
        assertTrue(java.nio.file.Files.exists(TEST_DATA.resolve("uploads").resolve(id).resolve("original")));
    }
    @Test void simultaneousSameNameCreationHasOneWinnerAndOneConflict() throws Exception {
        for (String kind : List.of("category", "tag")) {
            organization.taxonomy(kind, true); String name = "Concurrent " + UUID.randomUUID();
            var executor = java.util.concurrent.Executors.newFixedThreadPool(2); var start = new java.util.concurrent.CountDownLatch(1);
            try {
                List<java.util.concurrent.Future<Integer>> outcomes = new ArrayList<>();
                for (int i = 0; i < 2; i++) { String submitted = i == 0 ? name : "  " + name.toLowerCase(Locale.ROOT) + "  "; outcomes.add(executor.submit(() -> { start.await(); try { organization.createTaxonomy(kind, Jsons.object().put("name", submitted)); return 201; } catch (ApiException error) { return error.getStatus(); } })); }
                start.countDown(); List<Integer> statuses = new ArrayList<>(); for (var future : outcomes) statuses.add(future.get(15, java.util.concurrent.TimeUnit.SECONDS));
                Collections.sort(statuses); assertEquals(List.of(201, 409), statuses);
                assertEquals(1, store.list(kind).stream().filter(d -> name.equalsIgnoreCase(d.data().path("name").asText())).count());
            } finally { executor.shutdownNow(); }
        }
    }
    @Test void simultaneousPublicationAndDeletionNeverLeaveAPublicReferenceToDeletedMedia() throws Exception {
        String id = upload(); String mediaRevision = media.admin(id).path("revision").asText(); String profileRevision = profile.adminProfile().path("revision").asText();
        ObjectNode patch = json("{\"resume\":{\"mediaId\":\"" + id + "\",\"downloadEnabled\":true},\"confirmPublicMediaIds\":[\"" + id + "\"]}");
        var executor = java.util.concurrent.Executors.newFixedThreadPool(2); var start = new java.util.concurrent.CountDownLatch(1);
        try {
            var publish = executor.submit(() -> { start.await(); try { profile.updateProfile(profileRevision, patch); return 200; } catch (ApiException error) { return error.getStatus(); } });
            var delete = executor.submit(() -> { start.await(); try { media.delete(id, mediaRevision, Jsons.object()); return 204; } catch (ApiException error) { return error.getStatus(); } });
            start.countDown(); int published = publish.get(15, java.util.concurrent.TimeUnit.SECONDS), deleted = delete.get(15, java.util.concurrent.TimeUnit.SECONDS);
            if (published == 200) { assertEquals(409, deleted); assertEquals("ready", media.admin(id).path("status").asText()); assertEquals("public", media.admin(id).path("visibility").asText()); }
            else { assertEquals(204, deleted); assertEquals(422, published); assertFalse(id.equals(profile.adminProfile().path("resume").path("mediaId").asText())); assertEquals("deleted", media.admin(id).path("status").asText()); }
        } finally { executor.shutdownNow(); }
    }
    @Test void readyMetadataWithoutOriginalBytesCannotPassPublicationPreflight() throws Exception {
        String id = upload(); java.nio.file.Files.delete(TEST_DATA.resolve("uploads").resolve(id).resolve("original"));
        assertEquals(422, assertThrows(ApiException.class, () -> media.validateReferences(json("{\"bodyMarkdown\":\"media:" + id + "\"}"))).getStatus());
    }
    @Test void invalidMemberIdsAreValidationErrorsRatherThanMissingRouteErrors() throws Exception {
        ObjectNode series = organization.createSeries(json("{\"name\":\"Invalid member " + UUID.randomUUID() + "\"}"));
        assertEquals(422, assertThrows(ApiException.class, () -> organization.members(series.path("id").asText(), series.path("revision").asText(), json("{\"contentIds\":[\"c_missing\"]}"))).getStatus());
    }
    @Test void aNewVisibleSeriesReusingAnotherSeriesCoverStillRequiresConfirmation() throws Exception {
        var image = new java.awt.image.BufferedImage(2, 2, java.awt.image.BufferedImage.TYPE_INT_RGB); var bytes = new java.io.ByteArrayOutputStream(); javax.imageio.ImageIO.write(image, "png", bytes);
        String id = media.upload(new MockMultipartFile("file", "series.png", "image/png", bytes.toByteArray()), "").path("id").asText();
        ObjectNode first = json("{\"name\":\"First " + UUID.randomUUID() + "\",\"visible\":true,\"coverMediaId\":\"" + id + "\",\"confirmPublicMediaIds\":[\"" + id + "\"]}");
        organization.createSeries(first);
        assertEquals(409, assertThrows(ApiException.class, () -> organization.createSeries(json("{\"name\":\"Second " + UUID.randomUUID() + "\",\"visible\":true,\"coverMediaId\":\"" + id + "\"}"))).getStatus());
        ObjectNode hidden = organization.createSeries(json("{\"name\":\"Hidden " + UUID.randomUUID() + "\",\"visible\":false,\"coverMediaId\":\"" + id + "\"}"));
        assertEquals(409, assertThrows(ApiException.class, () -> organization.updateSeries(hidden.path("id").asText(), hidden.path("revision").asText(), json("{\"visible\":true}"))).getStatus());
    }
}
