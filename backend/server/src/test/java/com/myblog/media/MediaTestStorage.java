package com.myblog.media;

import java.net.URI;
import java.nio.file.Path;

/** Same isolated files for Surefire/Failsafe JVMs sharing one isolated database. */
final class MediaTestStorage {
    private MediaTestStorage() {}
    static Path root() {
        String url = System.getenv("BLOG_TEST_DB_URL");
        if (url == null || !url.startsWith("jdbc:mysql://")) throw new IllegalStateException("An isolated MySQL test database is required");
        String path = URI.create(url.substring(5)).getPath();
        if (path == null || !path.matches("/my_blog_test_[a-z0-9_]+")) throw new IllegalStateException("Refusing files outside the test database namespace");
        String ownedRuntime = System.getenv("BLOG_DATA_DIR");
        if (ownedRuntime != null && !ownedRuntime.isBlank()) return Path.of(ownedRuntime).resolve("media-tests");
        return Path.of(System.getProperty("java.io.tmpdir"), "my-blog-media-tests", path.substring(1));
    }
}
