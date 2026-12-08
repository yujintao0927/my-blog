package com.myblog.core;

import java.io.IOException;
import java.nio.file.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class StoragePaths {
    private final Path dataDir;
    private final Path backupDir;
    public StoragePaths(@Value("${blog.data-dir}") String data, @Value("${blog.backup-dir}") String backups) {
        dataDir = resolve(Path.of(data).toAbsolutePath().normalize());
        backupDir = resolve(Path.of(backups).toAbsolutePath().normalize());
        if (dataDir.startsWith(backupDir) || backupDir.startsWith(dataDir)) throw new IllegalArgumentException("Data and backup directories must be independent");
    }
    private static Path resolve(Path path) {
        try {
            if (Files.exists(path)) return path.toRealPath();
            if (path.getParent() == null) return path;
            return resolve(path.getParent()).resolve(path.getFileName()).normalize();
        } catch (IOException ex) { throw new IllegalArgumentException("Cannot resolve storage directory", ex); }
    }
    public Path dataDir() { return dataDir; }
    public Path backupDir() { return backupDir; }
}
