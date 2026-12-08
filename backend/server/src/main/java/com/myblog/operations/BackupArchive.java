package com.myblog.operations;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.Document;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Validated local backup format. Reading never writes files or changes the database. */
public final class BackupArchive {
    public static final Set<String> BUSINESS_KINDS = Set.of(
            "content", "media", "profile", "site", "category", "tag", "series", "curation", "audit",
            "content-version", "content-link", "collection");
    private static final int MAX_ENTRY = 100 * 1024 * 1024;
    private static final long MAX_TOTAL = 512L * 1024 * 1024;
    private final ObjectMapper mapper;

    public BackupArchive(ObjectMapper mapper) { this.mapper = mapper; }

    public record Snapshot(Map<String, List<Document>> documents, Map<String, byte[]> files) {}

    public void write(Path destination, Map<String, List<Document>> documents, Path uploads) throws IOException {
        Map<String, byte[]> entries = new TreeMap<>();
        ObjectNode records = mapper.createObjectNode();
        for (String kind : new java.util.TreeSet<>(documents.keySet())) {
            if (!BUSINESS_KINDS.contains(kind)) { continue; }
            var items = records.putArray(kind);
            for (Document document : documents.get(kind)) {
                items.addObject().put("id", document.id()).put("version", document.version()).set("data", document.data().deepCopy());
            }
        }
        entries.put("records.json", mapper.writeValueAsBytes(records));
        Path normalizedUploads = uploads.toAbsolutePath().normalize();
        if (destination.toAbsolutePath().normalize().startsWith(normalizedUploads)) {
            throw invalid("Backup destination overlaps runtime uploads");
        }
        if (Files.exists(uploads, LinkOption.NOFOLLOW_LINKS)) {
            if (Files.isSymbolicLink(uploads)) { throw invalid("Upload root is a symbolic link"); }
            Path realRoot = uploads.toRealPath();
            try (var paths = Files.walk(uploads)) {
                for (Path file : paths.toList()) {
                    if (Files.isSymbolicLink(file) || !file.toRealPath().startsWith(realRoot)) { throw invalid("Unsafe upload path"); }
                    if (Files.isDirectory(file, LinkOption.NOFOLLOW_LINKS)) { continue; }
                    if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) > MAX_ENTRY) { throw invalid("Unsupported upload entry"); }
                    String name = safeRelativeName(uploads.relativize(file).toString().replace('\\', '/'));
                    entries.put("uploads/" + name, Files.readAllBytes(file));
                }
            }
        }
        if (entries.size() >= 10_000 || entries.values().stream().anyMatch(bytes -> bytes.length > MAX_ENTRY)
                || entries.values().stream().mapToLong(bytes -> bytes.length).sum() > MAX_TOTAL) { throw invalid("Backup exceeds local limit"); }
        ObjectNode manifest = mapper.createObjectNode().put("format", 1);
        ObjectNode hashes = manifest.putObject("sha256");
        entries.forEach((name, bytes) -> hashes.put(name, hash(bytes)));
        entries.put("manifest.json", mapper.writeValueAsBytes(manifest));
        Path parent = destination.toAbsolutePath().getParent();
        Files.createDirectories(parent);
        Path temporary = parent.resolve(".backup-" + UUID.randomUUID() + ".partial");
        try {
            try (var zip = new ZipOutputStream(Files.newOutputStream(temporary))) {
                for (var entry : entries.entrySet()) {
                    zip.putNextEntry(new ZipEntry(entry.getKey()));
                    zip.write(entry.getValue());
                    zip.closeEntry();
                }
            }
            // No replacement: immutable backup IDs must never overwrite an earlier archive.
            Files.move(temporary, destination);
        } finally { Files.deleteIfExists(temporary); }
    }

    public Snapshot read(Path archive) throws IOException {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        long total = 0;
        try (var zip = new ZipInputStream(Files.newInputStream(archive))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                String name = safeRelativeName(entry.getName());
                if (entry.isDirectory() || (!name.equals("manifest.json") && !name.equals("records.json") && !name.startsWith("uploads/"))) {
                    throw invalid("Unexpected backup entry");
                }
                if (entries.size() >= 10_000 || entries.containsKey(name)) { throw invalid("Duplicate or excessive backup entries"); }
                byte[] bytes = zip.readNBytes(MAX_ENTRY + 1);
                total += bytes.length;
                if (bytes.length > MAX_ENTRY || total > MAX_TOTAL) { throw invalid("Backup exceeds local limit"); }
                entries.put(name, bytes);
                zip.closeEntry();
            }
        }
        if (!entries.containsKey("manifest.json") || !entries.containsKey("records.json")) { throw invalid("Backup manifest or records missing"); }
        JsonNode manifest;
        JsonNode records;
        try {
            manifest = mapper.readTree(entries.remove("manifest.json"));
            records = mapper.readTree(entries.get("records.json"));
        } catch (IOException ex) { throw invalid("Invalid backup JSON"); }
        if (manifest == null || manifest.path("format").asInt() != 1 || !manifest.path("sha256").isObject() || records == null || !records.isObject()) {
            throw invalid("Unsupported backup format");
        }
        Set<String> expectedNames = new HashSet<>();
        manifest.path("sha256").fieldNames().forEachRemaining(expectedNames::add);
        if (!expectedNames.equals(entries.keySet())) { throw invalid("Backup manifest entry mismatch"); }
        for (var entry : entries.entrySet()) {
            if (!hash(entry.getValue()).equals(manifest.path("sha256").path(entry.getKey()).asText())) { throw invalid("Backup checksum mismatch"); }
        }
        Map<String, List<Document>> documents = new LinkedHashMap<>();
        for (var field = records.fields(); field.hasNext();) {
            var kind = field.next();
            if (!BUSINESS_KINDS.contains(kind.getKey()) || !kind.getValue().isArray()) { throw invalid("Forbidden backup document kind"); }
            List<Document> list = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            for (JsonNode item : kind.getValue()) {
                String id = item.path("id").asText();
                long version = item.path("version").asLong();
                if (id.isBlank() || id.length() > 191 || version < 1 || !item.path("data").isObject() || !ids.add(id)) { throw invalid("Invalid backup document"); }
                list.add(new Document(id, version, ((ObjectNode) item.path("data")).deepCopy()));
            }
            documents.put(kind.getKey(), List.copyOf(list));
        }
        Map<String, byte[]> files = new LinkedHashMap<>();
        entries.forEach((name, bytes) -> { if (name.startsWith("uploads/")) { files.put(name.substring(8), bytes); } });
        return new Snapshot(Map.copyOf(documents), Map.copyOf(files));
    }

    public static String safeRelativeName(String name) throws InvalidArchiveException {
        if (name == null || name.isBlank() || name.startsWith("/") || name.contains("\\") || name.contains(":") || name.indexOf('\0') >= 0) {
            throw invalid("Unsafe backup path");
        }
        for (String segment : name.split("/", -1)) {
            if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) { throw invalid("Unsafe backup path"); }
        }
        return name;
    }

    public static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("SHA-256 unavailable", ex); }
    }

    private static InvalidArchiveException invalid(String message) { return new InvalidArchiveException(message); }
    public static final class InvalidArchiveException extends IOException {
        public InvalidArchiveException(String message) { super(message); }
    }
}
