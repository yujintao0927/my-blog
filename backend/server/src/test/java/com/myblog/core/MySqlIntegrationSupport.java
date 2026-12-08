package com.myblog.core;

import java.net.URI;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Random-port HTTP and a caller-created, explicitly isolated MySQL database. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"blog.content.scheduler-enabled=false", "blog.jobs.enabled=false"})
@org.springframework.test.context.ActiveProfiles("test")
public abstract class MySqlIntegrationSupport {
    @Autowired private JdbcTemplate isolationJdbc;

    @BeforeEach
    void resetOwnedDatabaseBeforeFixtureSetup() {
        // Classes share one caller-owned database, but must never share fixture rows.
        // In particular, partial media fixtures are not valid published content.
        // The superclass callback runs before each subclass's account/fixture setup.
        isolationJdbc.update("DELETE FROM blog_idempotency");
        isolationJdbc.update("DELETE FROM blog_documents");
    }

    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) {
        String url = System.getenv("BLOG_TEST_DB_URL");
        if (url == null || !url.startsWith("jdbc:mysql://")) {
            throw new IllegalStateException("BLOG_TEST_DB_URL must select an isolated MySQL test database");
        }
        String path = URI.create(url.substring(5)).getPath();
        if (path == null || !path.matches("/my_blog_test_[a-z0-9_]+")) {
            throw new IllegalStateException("Refusing a database outside the my_blog_test_ namespace");
        }
        properties.add("spring.datasource.url", () -> url);
    }
}
