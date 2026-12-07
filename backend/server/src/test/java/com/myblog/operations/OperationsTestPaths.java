package com.myblog.operations;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

final class OperationsTestPaths {
    private OperationsTestPaths() {}
    static Path create(String name) throws IOException {
        String runtime = System.getenv("BLOG_DATA_DIR");
        if (runtime == null || runtime.isBlank()) { throw new IOException("Use backend/scripts/local-mysql.ps1 to provide an owned test runtime root"); }
        Path root = Path.of(runtime).toAbsolutePath().normalize();
        Path target = root.resolve("integration-" + name).normalize();
        if (!target.startsWith(root)) { throw new IOException("Test root escaped owned runtime directory"); }
        return Files.createDirectories(target);
    }
}
