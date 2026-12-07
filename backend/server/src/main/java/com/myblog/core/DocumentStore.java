package com.myblog.core;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.Optional;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Repository
@org.springframework.context.annotation.DependsOn("schemaMigrations")
public class DocumentStore {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    public DocumentStore(JdbcTemplate jdbc, ObjectMapper mapper) { this.jdbc = jdbc; this.mapper = mapper; }

    public Optional<Document> find(String kind, String id) {
        return query("SELECT id,version,payload FROM blog_documents WHERE kind=? AND id=?", kind, id).stream().findFirst();
    }
    public List<Document> list(String kind) {
        return query("SELECT id,version,payload FROM blog_documents WHERE kind=? ORDER BY id", kind);
    }
    public List<String> kinds() {
        return jdbc.queryForList("SELECT DISTINCT kind FROM blog_documents ORDER BY kind", String.class);
    }
    @Transactional
    public Document create(String kind, String id, ObjectNode data) {
        sharedBarrier();
        try {
            jdbc.update("INSERT INTO blog_documents(kind,id,version,payload) VALUES(?,?,1,?)", kind, id, data.toString());
        } catch (DuplicateKeyException ex) {
            throw new ApiException(409, "STATE_CONFLICT", "Resource already exists");
        }
        return new Document(id, 1, data.deepCopy());
    }
    @Transactional
    public Document update(String kind, String id, String expectedRevision, ObjectNode data) {
        sharedBarrier();
        long version = version(expectedRevision);
        int changed = jdbc.update("UPDATE blog_documents SET version=version+1,payload=? WHERE kind=? AND id=? AND version=?", data.toString(), kind, id, version);
        if (changed == 0) { conflict(kind, id); }
        return new Document(id, version + 1, data.deepCopy());
    }
    @Transactional
    public void delete(String kind, String id, String expectedRevision) {
        sharedBarrier();
        long version = version(expectedRevision);
        if (jdbc.update("DELETE FROM blog_documents WHERE kind=? AND id=? AND version=?", kind, id, version) == 0) { conflict(kind, id); }
    }
    public Document lock(String kind, String id) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("DocumentStore.lock requires a caller transaction");
        }
        sharedBarrier();
        return query("SELECT id,version,payload FROM blog_documents WHERE kind=? AND id=? FOR UPDATE", kind, id).stream()
                .findFirst().orElseThrow(() -> new ApiException(404, "NOT_FOUND", "Resource not found"));
    }
    public void sharedBarrier() {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) throw new IllegalStateException("Write barrier requires a caller transaction");
        jdbc.queryForObject("SELECT id FROM blog_write_barrier WHERE id='main' FOR SHARE", String.class);
    }
    private List<Document> query(String sql, Object... args) {
        return jdbc.query(sql, (rs, row) -> {
            try {
                return new Document(rs.getString("id"), rs.getLong("version"), (ObjectNode) mapper.readTree(rs.getString("payload")));
            } catch (JsonProcessingException | ClassCastException ex) {
                throw new IllegalStateException("Invalid stored document", ex);
            }
        }, args);
    }
    private void conflict(String kind, String id) {
        if (find(kind, id).isEmpty()) { throw new ApiException(404, "NOT_FOUND", "Resource not found"); }
        throw new ApiException(409, "VERSION_CONFLICT", "Resource changed; reload the latest revision");
    }
    private static long version(String value) {
        if (value == null || value.isBlank()) { throw new ApiException(428, "REVISION_REQUIRED", "Revision is required"); }
        try {
            if (!value.matches("r[1-9][0-9]*")) { throw new NumberFormatException(); }
            long version = Long.parseLong(value.substring(1));
            if (version == Long.MAX_VALUE) { throw new NumberFormatException(); }
            return version;
        } catch (NumberFormatException ex) {
            throw new ApiException(400, "INVALID_REQUEST", "Invalid resource revision");
        }
    }
}
