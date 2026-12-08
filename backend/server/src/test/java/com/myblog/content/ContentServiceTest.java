package com.myblog.content;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.Document;
import com.myblog.core.DocumentStore;
import com.myblog.core.ContentMediaPolicy;
import com.myblog.security.AuthService;
import com.myblog.security.Passwords;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;

import static org.assertj.core.api.Assertions.*;

class ContentServiceTest {
    private final ObjectMapper json = new ObjectMapper();
    private ContentService service;
    private BoundaryStore store;
    private Passwords passwords;
    private AuthService auth;
    private boolean administrator;

    @BeforeEach void setup() {
        store = new BoundaryStore();
        passwords = new Passwords();
        administrator = false;
        auth = new AuthService() {
            public com.myblog.security.AdminSession requireAdmin(jakarta.servlet.http.HttpServletRequest request) { throw new UnsupportedOperationException(); }
            public com.myblog.security.AdminSession requireWrite(jakarta.servlet.http.HttpServletRequest request) { throw new UnsupportedOperationException(); }
            public boolean isAdmin(jakarta.servlet.http.HttpServletRequest request) { return administrator; }
            public void revokeAll() { }
        };
        PlatformTransactionManager tx = new PlatformTransactionManager() {
            public TransactionStatus getTransaction(TransactionDefinition definition) { return new SimpleTransactionStatus(); }
            public void commit(TransactionStatus status) { }
            public void rollback(TransactionStatus status) { }
        };
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        beans.addBean("auth", auth);
        beans.addBean("audit", (com.myblog.core.AuditSink) (action, id, result, details) -> { });
        service = new ContentService(store, passwords, beans.getBeanProvider(AuthService.class),
            Clock.fixed(Instant.parse("2026-12-07T10:00:00Z"), ZoneOffset.UTC),
            new StaticListableBeanFactory().getBeanProvider(ContentMediaPolicy.class), tx,
            "http://localhost:8080", beans.getBeanProvider(com.myblog.core.AuditSink.class), new org.springframework.jdbc.core.JdbcTemplate());
    }

    @Test void referencesIncludeCoverAndAllStructuredMarkdownButNotExternalUrls() throws Exception {
        ObjectNode version = (ObjectNode) json.readTree("""
            {"coverMediaId":"m_cover","bodyMarkdown":"![a](media:m_picture) [file](media:m_pdf)",
             "project":{"backgroundMarkdown":"![b](media:m_nested)","sourceUrl":"https://example.com"}}
            """);
        assertThat(service.references(version)).containsExactlyInAnyOrder("m_cover", "m_picture", "m_pdf", "m_nested");
    }

    @Test void publicCardNeverIncludesWorkingDraftOrPrivateFields() throws Exception {
        Document doc = content("password");
        ObjectNode card = service.publicCard(doc, new MockHttpServletRequest());
        assertThat(card.path("title").asText()).isEqualTo("Live title");
        assertThat(card.path("locked").asBoolean()).isTrue();
        assertThat(card.toString()).doesNotContain("draft-secret", "body-secret", "private-summary", "passwordHash", "passwordGeneration", "revision", "project-secret");
    }

    @Test void publicSummaryAndReadCountAreExplicitOptIns() throws Exception {
        Document doc = content("public");
        doc.data().withObject("liveVersion").put("summaryPublic", true).put("showUpdatedAt", true);
        ObjectNode card = service.publicCard(doc, new MockHttpServletRequest());
        assertThat(card.path("summary").asText()).isEqualTo("private-summary");
        assertThat(card.has("readCount")).isFalse();
        assertThat(card.has("updatedAt")).isTrue();
    }

    @Test void missingMediaServiceIsReal503InsteadOfSuccessfulPublish() throws Exception {
        Document doc = content("public");
        doc.data().withObject("workingCopy").put("bodyMarkdown", "saved body");
        store.document = doc;
        assertThatThrownBy(() -> service.publish("c_one", "r7", json.createObjectNode().put("revision", "r7")))
            .hasMessageContaining("媒体");
        assertThat(store.updated).isFalse();
    }

    @Test void passwordCookieIsBoundToContentGenerationAndExactlySevenDays() throws Exception {
        Document one = content("password");
        one.data().put("passwordHash", passwords.hash("correct-content-password"));
        store.document = one;
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockHttpServletRequest request = new MockHttpServletRequest(); request.addHeader("Origin", "http://localhost:8080");
        ObjectNode result = service.unlock("c_one", "correct-content-password", request, response);
        assertThat(result.path("expiresAt").asText()).isEqualTo("2026-12-14T10:00:00Z");
        assertThat(result.toString()).doesNotContain("hash", "correct", "token");
        assertThat(response.getHeader("Set-Cookie")).contains("HttpOnly", "Max-Age=604800", "SameSite=Strict");
        assertThat(store.createdKind).isEqualTo("content-unlock");
        assertThat(store.created.path("contentId").asText()).isEqualTo("c_one");
        assertThat(store.created.path("passwordGeneration").asLong()).isEqualTo(2);
    }

    @Test void cannotReadUnpublishedEvenAsAdministrator() throws Exception {
        Document doc = content("public");
        doc.data().put("status", "withdrawn");
        administrator = true;
        assertThat(service.canRead(doc, new MockHttpServletRequest())).isFalse();
    }
    /** Captures calls at the persistence boundary only; all persistence and locks are tested on MySQL in IT. */
    static class BoundaryStore extends DocumentStore {
        Document document;
        boolean updated;
        ObjectNode created;
        String createdKind;
        BoundaryStore() { super(null, new ObjectMapper()); }
        @Override public java.util.Optional<Document> find(String kind, String id) {
            return kind.equals("content") && document != null && document.id().equals(id) ? java.util.Optional.of(document) : java.util.Optional.empty();
        }
        @Override public Document lock(String kind, String id) { return document; }
        @Override public Document create(String kind, String id, ObjectNode value) { createdKind = kind; created = value; return new Document(id, 1, value); }
        @Override public Document update(String kind, String id, String revision, ObjectNode value) { updated = true; throw new AssertionError("Unexpected write in boundary test"); }
    }

    private Document content(String access) throws Exception {
        ObjectNode data = (ObjectNode) json.readTree("""
            {"type":"article","status":"published","accessMode":"public","passwordHash":"hash","passwordGeneration":2,
             "slug":"stable","aliases":[],"readCount":9,"workingCopy":{"title":"draft-secret"},
             "liveVersion":{"title":"Live title","bodyMarkdown":"body-secret","summary":"private-summary",
              "summaryPublic":false,"showUpdatedAt":false,"updatedAt":"2026-12-07T10:00:00Z",
              "publishedAt":"2026-12-01T10:00:00Z","tagIds":[],"project":{"resultMarkdown":"project-secret"}}}
            """);
        data.put("accessMode", access);
        return new Document("c_one", 7L, data);
    }
}
