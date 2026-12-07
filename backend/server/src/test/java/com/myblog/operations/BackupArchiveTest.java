package com.myblog.operations;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.myblog.core.Document;
import com.myblog.core.Jsons;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.assertj.core.api.Assertions.*;

class BackupArchiveTest {
    @TempDir Path root;

    @Test void roundTripPreservesContentPasswordHashAndMediaBytesButExcludesAccountsAndTokens() throws Exception {
        Path uploads = Files.createDirectories(root.resolve("uploads"));
        byte[] image = new byte[]{1, 3, 5, 7};
        Files.write(uploads.resolve("m_one.original"), image);
        var content = new Document("c_one", 7, Jsons.object().put("passwordHash", "hash-kept-for-restore"));
        var secret = new Document("main", 1, Jsons.object().put("passwordHash", "ADMIN_SECRET_CANARY"));
        var archive = new BackupArchive(new ObjectMapper());
        Path target = root.resolve("backup.zip");
        archive.write(target, Map.of("content", List.of(content), "admin", List.of(secret),
                "admin-session", List.of(secret), "unlock", List.of(secret), "idempotency", List.of(secret)), uploads);
        var restored = archive.read(target);
        assertThat(restored.documents().keySet()).containsExactly("content");
        assertThat(restored.documents().get("content").getFirst().version()).isEqualTo(7);
        assertThat(restored.documents().get("content").getFirst().data().path("passwordHash").asText()).isEqualTo("hash-kept-for-restore");
        assertThat(restored.files().get("m_one.original")).containsExactly(image);
        try (var zip = new java.util.zip.ZipFile(target.toFile())) {
            String records = new String(zip.getInputStream(zip.getEntry("records.json")).readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            assertThat(records).doesNotContain("ADMIN_SECRET_CANARY", "admin-session", "idempotency");
        }
    }

    @Test void rejectsZipTraversalBeforeReturningAnyRestoreData() throws Exception {
        Path target = root.resolve("traversal.zip");
        try (var zip = new ZipOutputStream(Files.newOutputStream(target))) {
            zip.putNextEntry(new ZipEntry("uploads/../escape.txt"));
            zip.write(new byte[]{9});
            zip.closeEntry();
        }
        assertThatThrownBy(() -> new BackupArchive(new ObjectMapper()).read(target)).isInstanceOf(BackupArchive.InvalidArchiveException.class);
        assertThat(root.resolve("escape.txt")).doesNotExist();
    }

    @Test void rejectsUnmanifestedFileOrMissingManifest() throws Exception {
        Path target = root.resolve("incomplete.zip");
        try (var zip = new ZipOutputStream(Files.newOutputStream(target))) {
            zip.putNextEntry(new ZipEntry("uploads/m_extra"));
            zip.write(new byte[]{4});
            zip.closeEntry();
        }
        assertThatThrownBy(() -> new BackupArchive(new ObjectMapper()).read(target)).isInstanceOf(BackupArchive.InvalidArchiveException.class);
    }

    @Test void rejectsUnsafeRelativeNames() throws Exception {
        assertThatThrownBy(() -> BackupArchive.safeRelativeName("../private.txt")).isInstanceOf(BackupArchive.InvalidArchiveException.class);
        assertThatThrownBy(() -> BackupArchive.safeRelativeName("C:/private.txt")).isInstanceOf(BackupArchive.InvalidArchiveException.class);
        assertThatThrownBy(() -> BackupArchive.safeRelativeName("a\\..\\private.txt")).isInstanceOf(BackupArchive.InvalidArchiveException.class);
        assertThat(BackupArchive.safeRelativeName("nested/m_one.original")).isEqualTo("nested/m_one.original");
    }

    @Test void rejectsModifiedRecordsEvenWhenZipIsReadable() throws Exception {
        var archive = new BackupArchive(new ObjectMapper());
        Path original = root.resolve("valid.zip");
        archive.write(original, Map.of("content", List.of(new Document("c_one", 1, Jsons.object().put("bodyMarkdown", "ORIGINAL")))), root.resolve("absent-uploads"));
        Path modified = root.resolve("modified.zip");
        try (var source = new java.util.zip.ZipFile(original.toFile()); var target = new ZipOutputStream(Files.newOutputStream(modified))) {
            for (var entries = source.entries(); entries.hasMoreElements();) {
                var entry = entries.nextElement();
                byte[] bytes = source.getInputStream(entry).readAllBytes();
                if (entry.getName().equals("records.json")) {
                    bytes = new String(bytes, java.nio.charset.StandardCharsets.UTF_8).replace("ORIGINAL", "MODIFIED").getBytes(java.nio.charset.StandardCharsets.UTF_8);
                }
                target.putNextEntry(new ZipEntry(entry.getName())); target.write(bytes); target.closeEntry();
            }
        }
        assertThatThrownBy(() -> archive.read(modified)).isInstanceOf(BackupArchive.InvalidArchiveException.class).hasMessageContaining("checksum");
    }

    @Test void neverOverwritesAnExistingBackupFile() throws Exception {
        Path existing = Files.writeString(root.resolve("existing.zip"), "KEEP_EXISTING");
        assertThatThrownBy(() -> new BackupArchive(new ObjectMapper()).write(existing, Map.of(), root.resolve("no-uploads")))
                .isInstanceOf(java.io.IOException.class);
        assertThat(Files.readString(existing)).isEqualTo("KEEP_EXISTING");
    }
}
