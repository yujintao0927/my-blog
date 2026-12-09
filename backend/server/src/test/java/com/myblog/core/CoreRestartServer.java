package com.myblog.core;

import com.myblog.BlogApplication;
import java.net.URI;
import java.nio.file.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.context.WebServerApplicationContext;

/** Test-only child JVM. It exposes the test operation so persistence can be tested across process death. */
public class CoreRestartServer {
    public static void main(String[] args) throws Exception {
        String url = System.getenv("BLOG_TEST_DB_URL");
        if (url == null || !url.startsWith("jdbc:mysql://") || !URI.create(url.substring(5)).getPath().matches("/my_blog_test_[a-z0-9_]+")) {
            throw new IllegalStateException("Isolated test database required");
        }
        var context = new SpringApplicationBuilder(BlogApplication.class, IdempotencyIT.Endpoints.class).profiles("test")
                .properties("server.port=0", "spring.main.banner-mode=off", "logging.level.root=ERROR",
                        "blog.content.scheduler-enabled=false", "blog.jobs.enabled=false").run();
        int port = ((WebServerApplicationContext) context).getWebServer().getPort();
        Files.writeString(Path.of(System.getenv("BLOG_CORE_TEST_PORT_FILE")), Integer.toString(port));
    }
}
