package com.myblog.core;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** Additive, restartable migrations. MySQL DDL commits implicitly; each script must be restart-safe. */
@Component("schemaMigrations")
@org.springframework.context.annotation.DependsOn("blog-com.myblog.config.BlogProperties")
public class SchemaMigrations implements InitializingBean {
    private static final List<String> SCRIPTS = List.of("V1__documents.sql", "V2__idempotency.sql", "V3__write_barrier.sql");
    private final DataSource source;
    public SchemaMigrations(DataSource source) { this.source = source; }
    @Override public void afterPropertiesSet() throws Exception {
        try (Connection connection = source.getConnection()) {
            connection.setAutoCommit(true);
            try (var statement = connection.createStatement(); var result = statement.executeQuery("SELECT GET_LOCK(SHA2(CONCAT('my-blog-schema:',DATABASE()),256),30)")) {
                if (!result.next() || result.getInt(1) != 1) throw new IllegalStateException("Schema migration lock unavailable");
            }
            try {
                try (var statement = connection.createStatement()) {
                    statement.execute("CREATE TABLE IF NOT EXISTS blog_schema_versions(version INT PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)) ENGINE=InnoDB");
                    try (var versions = statement.executeQuery("SELECT MAX(version) FROM blog_schema_versions")) {
                        if (versions.next() && versions.getInt(1) > SCRIPTS.size()) throw new IllegalStateException("Database schema is newer than this application");
                    }
                }
                for (int index = 0; index < SCRIPTS.size(); index++) {
                    String sql = new ClassPathResource("db/migration/" + SCRIPTS.get(index)).getContentAsString(StandardCharsets.UTF_8);
                    // Normalize platform line endings so checkouts on different operating systems agree.
                    String checksum = Digests.sha256(sql.replace("\r\n", "\n"));
                    int version = index + 1;
                    try (var existing = connection.prepareStatement("SELECT checksum FROM blog_schema_versions WHERE version=?")) {
                        existing.setInt(1, version);
                        try (var result = existing.executeQuery()) {
                            if (result.next()) {
                                if (!checksum.equals(result.getString(1))) throw new IllegalStateException("Applied schema migration checksum changed");
                                continue;
                            }
                        }
                    }
                    for (String fragment : sql.split(";")) if (!fragment.isBlank()) {
                        try (var statement = connection.createStatement()) { statement.execute(fragment); }
                    }
                    try (var applied = connection.prepareStatement("INSERT INTO blog_schema_versions(version,checksum) VALUES(?,?)")) {
                        applied.setInt(1, version); applied.setString(2, checksum); applied.executeUpdate();
                    }
                }
            } finally {
                try (var statement = connection.createStatement()) { statement.execute("SELECT RELEASE_LOCK(SHA2(CONCAT('my-blog-schema:',DATABASE()),256))"); }
            }
        }
    }
}
