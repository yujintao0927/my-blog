package com.myblog.media;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.organization.OrganizationService;
import com.myblog.profile.ProfileService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class MediaOrganizationTest extends MySqlIntegrationSupport {
    static final java.nio.file.Path TEST_DATA = java.nio.file.Path.of(System.getProperty("java.io.tmpdir"), "my-blog-media-tests", UUID.randomUUID().toString());
    @org.springframework.test.context.DynamicPropertySource
    static void mediaData(org.springframework.test.context.DynamicPropertyRegistry properties) { properties.add("blog.data-dir", () -> TEST_DATA.toString()); }
    @MockitoBean com.myblog.security.AuthService auth;
    @MockitoBean AuditSink audit;
    @Autowired MediaService media;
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
        org.mockito.Mockito.doThrow(new IllegalStateException("audit unavailable")).when(audit).record(org.mockito.ArgumentMatchers.eq("profile.update"), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any());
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
}
