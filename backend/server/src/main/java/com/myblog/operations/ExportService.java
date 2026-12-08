package com.myblog.operations;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.ApiException;
import com.myblog.core.Document;
import com.myblog.core.Jsons;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.stereotype.Service;

@Service
public class ExportService {
    private static final Pattern MEDIA = Pattern.compile("media:(m_[A-Za-z0-9_-]+)");
    private final OperationsService operations;
    public ExportService(OperationsService operations) { this.operations = operations; }

    public ObjectNode start(ObjectNode request) {
        List<Document> selected = select(request);
        if (request.has("includeMedia") && (!request.path("includeMedia").isBoolean() || !request.path("includeMedia").asBoolean())) {
            throw new ApiException(422, "VALIDATION_FAILED", "This export includes referenced media");
        }
        Map<String, byte[]> files = new LinkedHashMap<>();
        Set<String> missing = new java.util.TreeSet<>();
        long size = 0;
        for (Document document : selected) {
            ObjectNode data = document.data();
            ObjectNode working = data.path("workingCopy").isObject() ? (ObjectNode) data.path("workingCopy") : Jsons.object();
            String markdown = markdown(working);
            Set<String> mediaIds = new HashSet<>();
            collectMedia(working, mediaIds);
            if (working.hasNonNull("coverMediaId")) { mediaIds.add(working.path("coverMediaId").asText()); }
            for (String id : mediaIds) {
                if (!id.matches("m_[A-Za-z0-9_-]+")) { throw new ApiException(422, "VALIDATION_FAILED", "Invalid media reference"); }
                Path uploads = operations.dataRoot.resolve("uploads");
                Path original = uploads.resolve(id).resolve("original");
                Document media = operations.store.find("media", id).orElse(null);
                try {
                    if (media == null || !media.data().path("status").asText().equals("ready") || !Files.isRegularFile(original)
                            || Files.isSymbolicLink(original) || !original.toRealPath().startsWith(uploads.toRealPath())) {
                        missing.add(id); continue;
                    }
                    if (!files.containsKey("media/" + id + "/original")) {
                        if (Files.size(original) > 100L * 1024 * 1024) { throw new ApiException(422, "VALIDATION_FAILED", "Export media exceeds local limit"); }
                        byte[] bytes = Files.readAllBytes(original);
                        size += bytes.length;
                        if (size > 512L * 1024 * 1024) { throw new ApiException(422, "VALIDATION_FAILED", "Export exceeds local limit"); }
                        files.put("media/" + id + "/original", bytes);
                    }
                } catch (IOException ex) { missing.add(id); }
            }
            markdown = MEDIA.matcher(markdown).replaceAll("../media/$1/original");
            byte[] markdownBytes = markdown.getBytes(StandardCharsets.UTF_8);
            files.put("contents/" + safeId(document.id()) + ".md", markdownBytes);
            ObjectNode metadata = Jsons.object().put("id", document.id()).put("type", data.path("type").asText())
                    .put("status", data.path("status").asText()).put("exportedVersion", "workingCopy");
            for (String key : new String[]{"title", "categoryId", "tagIds", "summary", "summaryPublic", "coverMediaId", "publishedAt", "showUpdatedAt"}) {
                if (working.has(key)) { metadata.set(key, working.get(key).deepCopy()); }
            }
            for (String key : new String[]{"createdAt", "accessMode"}) {
                if (data.has(key)) { metadata.set(key, data.get(key).deepCopy()); }
            }
            if (working.path("project").isObject()) {
                ObjectNode project = metadata.putObject("project");
                for (String key : new String[]{"name", "oneLineIntro", "techStack", "projectPeriod", "sourceUrl", "demoUrl"}) {
                    if (working.path("project").has(key)) { project.set(key, working.path("project").get(key).deepCopy()); }
                }
            }
            byte[] metadataBytes = metadata.toString().getBytes(StandardCharsets.UTF_8);
            size += markdownBytes.length + metadataBytes.length;
            if (size > 512L * 1024 * 1024) { throw new ApiException(422, "VALIDATION_FAILED", "Export exceeds local limit"); }
            files.put("contents/" + safeId(document.id()) + ".json", metadataBytes);
        }
        ObjectNode manifest = Jsons.object().put("format", "my-blog-markdown-export-v1");
        var missingArray = manifest.putArray("missingMediaIds"); missing.forEach(missingArray::add);
        files.put("export-manifest.json", manifest.toString().getBytes(StandardCharsets.UTF_8));
        Document operation = operations.newOperation("export");
        if (!missing.isEmpty()) {
            ObjectNode state = operation.data().deepCopy(); state.set("missingMediaIds", missingArray.deepCopy());
            operations.store.update("operation", operation.id(), operation.revision(), state);
        }
        operations.submitAfterCommit(operation.id(), () -> write(operation.id(), files));
        return Jsons.object().put("operationId", operation.id()).put("status", "pending");
    }

    private List<Document> select(ObjectNode request) {
        for (String key : new String[]{"contentIds", "types"}) {
            if (request.has(key) && !request.path(key).isArray()) { throw new ApiException(422, "VALIDATION_FAILED", "Export scope must be an array"); }
        }
        Set<String> ids = strings(request.path("contentIds"));
        Set<String> types = strings(request.path("types"));
        if (ids.isEmpty() == types.isEmpty() || !Set.of("article", "note", "project").containsAll(types)) {
            throw new ApiException(422, "VALIDATION_FAILED", "Select content IDs or content types explicitly");
        }
        List<Document> selected = new ArrayList<>();
        if (!ids.isEmpty()) {
            for (String id : ids) { selected.add(operations.store.find("content", id).orElseThrow(() -> new ApiException(422, "VALIDATION_FAILED", "Selected content does not exist"))); }
        } else {
            operations.store.list("content").stream().filter(doc -> types.contains(doc.data().path("type").asText())
                    && !doc.data().path("status").asText().equals("trashed")).forEach(selected::add);
        }
        if (selected.isEmpty() || selected.size() > 1000 || selected.stream().anyMatch(doc -> doc.data().path("status").asText().equals("trashed"))) {
            throw new ApiException(422, "VALIDATION_FAILED", "Export scope is empty, too large, or includes trash");
        }
        return List.copyOf(selected);
    }

    private Set<String> strings(JsonNode values) {
        Set<String> result = new java.util.LinkedHashSet<>();
        for (JsonNode value : values) {
            if (!value.isTextual() || value.asText().isBlank() || !result.add(value.asText())) { throw new ApiException(422, "VALIDATION_FAILED", "Invalid or duplicate export scope value"); }
        }
        return result;
    }

    private String markdown(ObjectNode working) {
        StringBuilder result = new StringBuilder(working.path("bodyMarkdown").asText(""));
        JsonNode project = working.path("project");
        for (String[] field : new String[][]{{"backgroundMarkdown", "Background"}, {"responsibilityMarkdown", "Responsibilities"}, {"resultMarkdown", "Results"}}) {
            if (!project.path(field[0]).asText().isBlank()) { result.append("\n\n## ").append(field[1]).append("\n\n").append(project.path(field[0]).asText()); }
        }
        return result.toString();
    }

    private void collectMedia(JsonNode node, Set<String> ids) {
        if (node.isTextual()) { var matcher = MEDIA.matcher(node.asText()); while (matcher.find()) { ids.add(matcher.group(1)); } }
        else if (node.isContainerNode()) { node.elements().forEachRemaining(child -> collectMedia(child, ids)); }
    }

    private void write(String id, Map<String, byte[]> files) {
        Path destination = exportPath(id);
        Path partial = destination.resolveSibling(id + ".partial");
        try {
            operations.operationState(id, "running", null);
            Files.createDirectories(destination.getParent());
            try (var zip = new ZipOutputStream(Files.newOutputStream(partial))) {
                for (var file : files.entrySet()) {
                    zip.putNextEntry(new ZipEntry(BackupArchive.safeRelativeName(file.getKey())));
                    zip.write(file.getValue()); zip.closeEntry();
                }
            }
            Files.move(partial, destination);
            operations.operationState(id, "succeeded", null);
        } catch (Exception ex) {
            operations.operationState(id, "failed", "EXPORT_STORAGE_FAILED");
        } finally {
            try { Files.deleteIfExists(partial); }
            catch (IOException cleanupFailure) { org.slf4j.LoggerFactory.getLogger(ExportService.class).warn("Export staging cleanup failed for operation {}", id); }
        }
    }

    public Path download(String id) {
        Document operation = operations.operation(id);
        if (!operation.data().path("kind").asText().equals("export") || !operations.now().isBefore(Instant.parse(operation.data().path("expiresAt").asText()))) {
            throw new ApiException(404, "NOT_FOUND", "Export is unavailable or expired");
        }
        if (!operation.data().path("status").asText().equals("succeeded")) { throw new ApiException(409, "STATE_CONFLICT", "Export is not complete"); }
        Path path = exportPath(id);
        if (!Files.isRegularFile(path)) { throw new ApiException(404, "NOT_FOUND", "Export file is unavailable"); }
        return path;
    }

    public void cleanupExpired() {
        for (Document operation : operations.store.list("operation")) {
            if (operation.data().path("kind").asText().equals("export")
                    && !operations.now().isBefore(Instant.parse(operation.data().path("expiresAt").asText()))) {
                try { Files.deleteIfExists(exportPath(operation.id())); }
                catch (IOException ex) {
                    org.slf4j.LoggerFactory.getLogger(ExportService.class).warn("Expired export cleanup failed for operation {}", operation.id());
                }
            }
        }
    }

    private String safeId(String id) {
        if (!id.matches("[A-Za-z0-9_-]{1,191}")) { throw new ApiException(422, "VALIDATION_FAILED", "Invalid export identifier"); }
        return id;
    }
    private Path exportPath(String id) { return operations.dataRoot.resolve("exports").resolve(safeId(id) + ".zip"); }
}
