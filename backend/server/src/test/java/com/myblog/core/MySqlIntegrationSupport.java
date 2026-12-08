package com.myblog.core;

import java.net.URI;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Random-port HTTP and a caller-created, explicitly isolated MySQL database. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"blog.content.scheduler-enabled=false", "blog.jobs.enabled=false"})
public abstract class MySqlIntegrationSupport {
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
