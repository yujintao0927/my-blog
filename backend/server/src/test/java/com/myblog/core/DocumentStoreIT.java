package com.myblog.core;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;

class DocumentStoreIT extends MySqlIntegrationSupport {
    @Autowired JdbcTemplate jdbc;
    @Autowired DocumentStore store;
    @Autowired TransactionTemplate tx;
    @Autowired AuditSink audit;
    @Test void defaultAndTemplateIsolationAreReadCommitted() {
        assertThat(tx.getIsolationLevel()).isEqualTo(org.springframework.transaction.TransactionDefinition.ISOLATION_READ_COMMITTED);
        assertThat(jdbc.queryForObject("SELECT @@transaction_isolation", String.class)).isEqualTo("READ-COMMITTED");
    }
    @Test void collectionLockSeesMembersCommittedAfterEarlierAuthenticationRead() throws Exception {
        String collection = Jsons.id("collection_"); String member = Jsons.id("member_");
        store.create("core-it-collection", collection, Jsons.object());
        var authenticated = new CountDownLatch(1); var committed = new CountDownLatch(1);
        try (var executor = Executors.newSingleThreadExecutor()) {
            var reader = executor.submit(() -> tx.execute(status -> {
                // Establish the same read sequence as authentication before a business collection lock.
                store.find("core-it-collection", collection);
                authenticated.countDown();
                try { if (!committed.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("commit timeout"); }
                catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
                store.lock("core-it-collection", collection);
                return store.list("core-it-member").stream().anyMatch(doc -> doc.id().equals(member));
            }));
            assertThat(authenticated.await(10, TimeUnit.SECONDS)).isTrue();
            try {
                tx.executeWithoutResult(status -> {
                    store.lock("core-it-collection", collection);
                    store.create("core-it-member", member, Jsons.object().put("name", "unique-name"));
                });
            } finally { committed.countDown(); }
            assertThat(reader.get(10, TimeUnit.SECONDS)).as("duplicate-name validation must observe committed member").isTrue();
        } finally {
            store.find("core-it-member", member).ifPresent(doc -> store.delete("core-it-member", member, doc.revision()));
            store.find("core-it-collection", collection).ifPresent(doc -> store.delete("core-it-collection", collection, doc.revision()));
        }
    }
    @Test void auditWhitelistsFieldsAndRollsBackWithResourceCollection() {
        String target = Jsons.id("target_");
        var details = Jsons.object().put("status", "published").put("password", "never-output-this").put("bodyMarkdown", "private-body").put("count", 2);
        audit.record("content.published", target, "succeeded", details);
        var records = store.list("audit").stream().filter(doc -> doc.data().path("targetId").asText().equals(target)).toList();
        assertThat(records).hasSize(1);
        assertThat(records.getFirst().data().toString()).contains("published").doesNotContain("never-output-this", "private-body", "password", "bodyMarkdown");
        String rolledBack = Jsons.id("rollback_");
        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            store.create("core-it-document", rolledBack, Jsons.object());
            audit.record("content.created", rolledBack, "succeeded", Jsons.object());
            store.create("core-it-document", rolledBack, Jsons.object());
        })).isInstanceOf(ApiException.class);
        assertThat(store.find("core-it-document", rolledBack)).isEmpty();
        assertThat(store.list("audit")).noneMatch(doc -> doc.data().path("targetId").asText().equals(rolledBack));
        records.forEach(doc -> store.delete("audit", doc.id(), doc.revision()));
    }
    @Test void persistentWriteBarrierIsPresent() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='blog_write_barrier'", Integer.class)).isEqualTo(1);
    }
    @Test void schemaMigrationsAreVersioned() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='blog_schema_versions'", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForList("SELECT version FROM blog_schema_versions ORDER BY version", Integer.class)).containsExactly(1, 2, 3);
    }
    @Test void restoreBarrierBlocksWritersUntilExclusiveTransactionCompletes() throws Exception {
        var locked = new CountDownLatch(1); var release = new CountDownLatch(1); var attempted = new CountDownLatch(1);
        String id = Jsons.id("test_");
        try (var executor = Executors.newFixedThreadPool(2)) {
            var restore = executor.submit(() -> tx.executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT id FROM blog_write_barrier WHERE id='main' FOR UPDATE", String.class);
                locked.countDown();
                try { if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("barrier timeout"); }
                catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            var writer = executor.submit(() -> { attempted.countDown(); return store.create("core-it-document", id, Jsons.object()); });
            assertThat(attempted.await(10, TimeUnit.SECONDS)).isTrue();
            try { assertThatThrownBy(() -> writer.get(250, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class); }
            finally { release.countDown(); }
            restore.get(10, TimeUnit.SECONDS);
            assertThat(writer.get(10, TimeUnit.SECONDS).revision()).isEqualTo("r1");
        } finally { store.find("core-it-document", id).ifPresent(doc -> store.delete("core-it-document", id, doc.revision())); }
    }
    @Test void invalidAndMissingResourcesDoNotMutateStoredPayload() {
        String id = Jsons.id("test_");
        var data = Jsons.object().put("unicode", "中文"); data.putObject("nested").putArray("values").add(1).addNull();
        var doc = store.create("core-it-document", id, data);
        assertThat(store.find("core-it-document", id).orElseThrow().data()).isEqualTo(data);
        for (String revision : java.util.List.of("abc", "r0", "W/\"r1\"")) {
            assertThatThrownBy(() -> store.update("core-it-document", id, revision, Jsons.object())).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(400));
        }
        assertThatThrownBy(() -> store.update("core-it-document", id, null, Jsons.object())).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(428));
        assertThatThrownBy(() -> store.update("core-it-document", id, "r2", Jsons.object())).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(409));
        assertThat(store.find("core-it-document", id).orElseThrow()).isEqualTo(doc);
        store.delete("core-it-document", id, "r1");
        assertThatThrownBy(() -> store.update("core-it-document", id, "r1", data)).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(404));
        assertThatThrownBy(() -> tx.execute(status -> store.lock("core-it-document", id))).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(404));
    }

    @Test void documentTableExistsInRealMysql() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='blog_documents'", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT VERSION()", String.class)).doesNotContain("H2");
    }
    @Test void casAllowsExactlyOneWriterAndFindReturnsIndependentCopies() throws Exception {
        String id = Jsons.id("test_");
        var first = store.create("core-it-document", id, Jsons.object().put("value", "original"));
        store.find("core-it-document", id).orElseThrow().data().put("value", "local-only");
        assertThat(store.find("core-it-document", id).orElseThrow().data().path("value").asText()).isEqualTo("original");
        try (var executor = Executors.newFixedThreadPool(4)) {
            var futures = new java.util.ArrayList<Future<Integer>>();
            for (int i=0;i<4;i++) futures.add(executor.submit(() -> {
                try { store.update("core-it-document", id, first.revision(), Jsons.object().put("value", "winner")); return 200; }
                catch (ApiException ex) { return ex.getStatus(); }
            }));
            var outcomes = new java.util.ArrayList<Integer>();
            for (var result : futures) outcomes.add(result.get(10, TimeUnit.SECONDS));
            assertThat(outcomes).containsExactlyInAnyOrder(200, 409, 409, 409);
        }
        assertThatThrownBy(() -> store.delete("core-it-document", id, null)).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(428));
        assertThatThrownBy(() -> store.delete("core-it-document", id, "r1")).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(409));
        store.delete("core-it-document", id, "r2");
    }
    @Test void callerTransactionRollsBackAndLockRequiresTransaction() {
        String id = Jsons.id("test_");
        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            store.create("core-it-document", id, Jsons.object());
            throw new IllegalStateException("rollback");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(store.find("core-it-document", id)).isEmpty();
        assertThatThrownBy(() -> store.lock("core-it-document", id)).isInstanceOf(IllegalStateException.class);
    }
    @Test void mysqlRowLockWaitsAndSeesCommittedRevision() throws Exception {
        String id = Jsons.id("test_");
        store.create("core-it-document", id, Jsons.object());
        var locked = new CountDownLatch(1); var release = new CountDownLatch(1); var attempted = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> tx.executeWithoutResult(status -> {
                var doc = store.lock("core-it-document", id); locked.countDown();
                try { if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("lock timeout"); }
                catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
                store.update("core-it-document", id, doc.revision(), Jsons.object().put("committed", true));
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            var second = executor.submit(() -> { attempted.countDown(); return tx.execute(status -> store.lock("core-it-document", id)); });
            assertThat(attempted.await(10, TimeUnit.SECONDS)).isTrue();
            try { assertThatThrownBy(() -> second.get(250, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class); }
            finally { release.countDown(); }
            first.get(10, TimeUnit.SECONDS);
            assertThat(second.get(10, TimeUnit.SECONDS).revision()).isEqualTo("r2");
        } finally { store.find("core-it-document", id).ifPresent(doc -> store.delete("core-it-document", id, doc.revision())); }
    }
}
