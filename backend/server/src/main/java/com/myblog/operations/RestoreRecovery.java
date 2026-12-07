package com.myblog.operations;

import com.fasterxml.jackson.databind.JsonNode;
import com.myblog.core.Jsons;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;

/** A durable filesystem journal reconciled against the transactional operation status on startup. */
final class RestoreRecovery {
    private final OperationsService operations;
    RestoreRecovery(OperationsService operations) { this.operations = operations; }

    void begin(String id, boolean hadUploads) throws IOException {
        validate(id);
        Files.createDirectories(operations.dataRoot);
        byte[] bytes = Jsons.object().put("operationId", id).put("hadUploads", hadUploads).toString()
                .getBytes(java.nio.charset.StandardCharsets.UTF_8);
        Path partial = journal(id).resolveSibling(id + "-journal.partial");
        Files.write(partial, bytes, java.nio.file.StandardOpenOption.CREATE_NEW);
        try { Files.move(partial, journal(id)); }
        finally { Files.deleteIfExists(partial); }
    }

    Path previous(String id) { validate(id); return operations.dataRoot.resolve("restore-" + id + "-previous"); }
    Path stage(String id) { validate(id); return operations.dataRoot.resolve("restore-" + id + "-new"); }
    private Path journal(String id) { validate(id); return operations.dataRoot.resolve("restore-" + id + "-recovery.json"); }
    void finish(String id) throws IOException { Files.deleteIfExists(journal(id)); }

    void recoverInterrupted() throws IOException {
        if (!Files.exists(operations.dataRoot)) { return; }
        try (var paths = Files.list(operations.dataRoot)) {
            for (Path file : paths.filter(path -> path.getFileName().toString().matches("restore-op_[a-f0-9]{32}-recovery\\.json")).toList()) {
                if (!Files.isRegularFile(file) || Files.isSymbolicLink(file) || Files.size(file) > 8192) { throw new IOException("Unsafe restore recovery journal"); }
                JsonNode record = operations.mapper.readTree(Files.readAllBytes(file));
                String id = record.path("operationId").asText(); validate(id);
                if (!file.equals(journal(id)) || !record.path("hadUploads").isBoolean()) { throw new IOException("Restore journal does not match its operation"); }
                var operation = operations.operation(id);
                Path uploads = operations.dataRoot.resolve("uploads");
                if (operation.data().path("status").asText().equals("succeeded")) {
                    if (!Files.isDirectory(uploads)) { throw new IOException("Committed restore files are missing; local recovery required"); }
                    deleteTree(previous(id));
                    operations.operationState(id, "succeeded", null);
                } else {
                    if (Files.exists(previous(id))) {
                        deleteTree(uploads);
                        Files.move(previous(id), uploads, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
                    } else if (!record.path("hadUploads").asBoolean()) { deleteTree(uploads); }
                    else if (!Files.isDirectory(uploads)) { throw new IOException("Previous restore files are missing; local recovery required"); }
                    operations.operationState(id, "failed", "RESTORE_INTERRUPTED");
                }
                deleteTree(stage(id));
                finish(id);
            }
        }
    }

    void deleteTree(Path directory) throws IOException {
        Path normalized = directory.toAbsolutePath().normalize();
        if (!normalized.startsWith(operations.dataRoot) || normalized.equals(operations.dataRoot)) { throw new IOException("Cleanup escaped runtime root"); }
        if (!Files.exists(directory, java.nio.file.LinkOption.NOFOLLOW_LINKS)) { return; }
        if (Files.isSymbolicLink(directory)) { throw new IOException("Cleanup target is a symbolic link"); }
        try (var paths = Files.walk(directory)) {
            for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) {
                if (Files.isSymbolicLink(path)) { throw new IOException("Cleanup contains a symbolic link"); }
                Files.delete(path);
            }
        }
    }
    private static void validate(String id) {
        if (!id.matches("op_[a-f0-9]{32}")) { throw new IllegalArgumentException("Invalid restore operation identifier"); }
    }
}
