package com.myblog.media;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.core.Document;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import jakarta.servlet.http.HttpServletRequest;
import javax.imageio.ImageIO;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.time.Clock;
import java.util.*;

@Service
public class MediaService implements ContentMediaPolicy {
    private static final long IMAGE_MAX = 10 * 1024 * 1024, PDF_MAX = 20 * 1024 * 1024;
    private final DocumentStore store;
    private final MediaVisibilityService visibility;
    private final Path root;
    private final Clock clock;
    private final AuditSink audit;
    public MediaService(DocumentStore store, MediaVisibilityService visibility, Clock clock, AuditSink audit,
                        @Value("${blog.data-dir:${BLOG_DATA_DIR:./data}}") String dataDir) {
        this.store = store; this.visibility = visibility; this.clock = clock; this.audit = audit;
        this.root = Path.of(dataDir).toAbsolutePath().normalize().resolve("uploads");
    }
    public ObjectNode uploadPolicy() {
        ObjectNode p = Jsons.object();
        var formats = p.putArray("allowedTypes");
        formats.add("image/png").add("image/jpeg").add("image/gif").add("application/pdf");
        if (ImageIO.getImageReadersByFormatName("webp").hasNext() && ImageIO.getImageWritersByFormatName("webp").hasNext()) formats.add("image/webp");
        p.put("maxImageBytes", IMAGE_MAX).put("maxPdfBytes", PDF_MAX).put("maxPixels", 40_000_000)
            .put("displayMaxDimension", 1920).put("thumbnailMaxDimension", 320)
            .put("animatedDisplay", "first-frame").put("originalPreserved", true);
        return p;
    }
    @Transactional(noRollbackFor = ApiException.class)
    public ObjectNode upload(MultipartFile file, String description) {
        if (file == null || file.isEmpty()) throw invalid("File is required");
        if (file.getSize() > PDF_MAX) throw new ApiException(413, "FILE_TOO_LARGE", "File exceeds the upload limit");
        checkDescription(description);
        byte[] bytes;
        try { bytes = file.getBytes(); } catch (IOException e) { throw new ApiException(422, "UPLOAD_FAILED", "Cannot read uploaded file"); }
        String mime = detect(bytes);
        if (!mime.equals("application/pdf") && bytes.length > IMAGE_MAX) throw new ApiException(413, "FILE_TOO_LARGE", "Image exceeds the upload limit");
        String id = Jsons.id("m_");
        String name = Objects.requireNonNullElse(file.getOriginalFilename(), "file").replaceAll("[\\\\/\\p{Cntrl}]", "_");
        if (name.length() > 200) name = name.substring(name.length() - 200);
        ObjectNode data = Jsons.object().put("name", name).put("mime", mime).put("size", bytes.length).put("status", "processing")
            .put("description", Objects.requireNonNullElse(description, "")).put("createdAt", clock.instant().toString()).put("everPublic", false);
        data.set("uploadPolicy", uploadPolicy());
        data.putArray("variants");
        Document doc = store.create("media", id, data);
        Path staging = null;
        try {
            Files.createDirectories(root);
            Path stagingRoot = root.getParent().resolve(".upload-staging"); Files.createDirectories(stagingRoot);
            Path directory = Files.createTempDirectory(stagingRoot, id + "-"); staging = directory;
            Files.write(directory.resolve("original"), bytes, StandardOpenOption.CREATE_NEW);
            var variants = data.putArray("variants");
            variants.add(variant(id, "original", mime, bytes.length));
            if (mime.startsWith("image/")) {
                BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
                for (var spec : Map.of("display", 1920, "thumbnail", 320).entrySet()) {
                    String format = mime.equals("image/jpeg") ? "jpg" : "png";
                    BufferedImage scaled = scale(image, spec.getValue(), format.equals("jpg"));
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    if (!ImageIO.write(scaled, format, out)) throw new IOException("No image writer");
                    byte[] optimized = out.toByteArray();
                    Files.write(directory.resolve(spec.getKey()), optimized, StandardOpenOption.CREATE_NEW);
                    variants.add(variant(id, spec.getKey(), format.equals("jpg") ? "image/jpeg" : "image/png", optimized.length)
                        .put("width", scaled.getWidth()).put("height", scaled.getHeight()));
                }
            }
            Files.move(directory, directory(id), StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException | RuntimeException e) {
            data.put("status", "failed").put("lastError", "File processing failed; upload a new file");
            if (staging != null) {
                try {
                    for (String variant : List.of("original", "display", "thumbnail")) Files.deleteIfExists(staging.resolve(variant));
                    Files.deleteIfExists(staging);
                } catch (IOException cleanup) { data.put("lastError", "File processing failed; temporary cleanup pending"); }
            }
            store.update("media", id, doc.revision(), data);
            audit.record("media.upload", id, "failed", Jsons.object().put("status", "failed"));
            throw new ApiException(422, "MEDIA_PROCESSING_FAILED", "File processing failed");
        }
        data.put("status", "ready"); store.update("media", id, doc.revision(), data);
        audit.record("media.upload", id, "succeeded", Jsons.object().put("mediaId", id));
        return admin(id);
    }
    private String detect(byte[] bytes) {
        if (bytes.length >= 8 && new String(bytes, 0, 5, java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-")) return "application/pdf";
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new ApiException(415, "UNSUPPORTED_MEDIA_TYPE", "Only validated PNG, JPEG, GIF and PDF files are accepted");
            var reader = readers.next();
            try {
                reader.setInput(input);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                String mime = switch (format) { case "png" -> "image/png"; case "jpeg", "jpg" -> "image/jpeg"; case "gif" -> "image/gif"; case "webp" -> "image/webp"; default -> ""; };
                if (mime.isEmpty() || (format.equals("webp") && !ImageIO.getImageWritersByFormatName("webp").hasNext())) throw new ApiException(415, "UNSUPPORTED_MEDIA_TYPE", "Unsupported image format");
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > 40_000_000) throw invalid("Image dimensions exceed the policy");
                if (reader.read(0) == null) throw invalid("Invalid image");
                return mime;
            } finally { reader.dispose(); }
        } catch (IOException e) { throw invalid("Invalid image file"); }
    }
    private BufferedImage scale(BufferedImage input, int max, boolean opaque) {
        double factor = Math.min(1d, (double) max / Math.max(input.getWidth(), input.getHeight()));
        BufferedImage output = new BufferedImage(Math.max(1, (int) (input.getWidth() * factor)), Math.max(1, (int) (input.getHeight() * factor)), opaque ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_INT_ARGB);
        var graphics = output.createGraphics();
        try { graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC); graphics.drawImage(input, 0, 0, output.getWidth(), output.getHeight(), null); }
        finally { graphics.dispose(); }
        return output;
    }
    private ObjectNode variant(String id, String name, String mime, long size) {
        return Jsons.object().put("name", name).put("mime", mime).put("size", size).put("url", "/api/v1/media/" + id + "/file?variant=" + name);
    }
    public ObjectNode admin(String id) {
        Document doc = require(id);
        ObjectNode result = Responses.resource(doc);
        List<ObjectNode> reasons = visibility.publicReasons(id);
        result.put("visibility", reasons.isEmpty() ? "private" : "public");
        var reasonArray = result.putArray("publicReasons"); reasons.forEach(reasonArray::add);
        var refs = result.putArray("references"); visibility.references(id).forEach(refs::add);
        return result;
    }
    public ObjectNode list(String kind, String query, int page, int size) {
        if (kind != null && !Set.of("image", "attachment").contains(kind)) throw new ApiException(400, "INVALID_QUERY", "Invalid media kind");
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        List<ObjectNode> items = store.list("media").stream().filter(d -> kind == null || ("image".equals(kind) == d.data().path("mime").asText().startsWith("image/")))
            .filter(d -> (d.data().path("name").asText() + " " + d.data().path("description").asText()).toLowerCase(Locale.ROOT).contains(q))
            .sorted(Comparator.comparing((Document d) -> d.data().path("createdAt").asText()).reversed().thenComparing(Document::id)).map(d -> admin(d.id())).toList();
        ObjectNode result = Responses.page(items.subList((int) Math.min((page - 1L) * size, items.size()), (int) Math.min((long) page * size, items.size())), page, size, items.size());
        result.set("uploadPolicy", uploadPolicy()); return result;
    }
    @Transactional
    public ObjectNode update(String id, String revision, ObjectNode patch) {
        if (patch.size() != 1 || !patch.has("description") || !patch.path("description").isTextual()) throw invalid("Only description may be changed");
        checkDescription(patch.path("description").asText());
        Document doc = store.lock("media", id); ObjectNode data = doc.data().deepCopy(); data.set("description", patch.get("description"));
        store.update("media", id, revision, data); audit.record("media.update", id, "succeeded", Jsons.object()); return admin(id);
    }
    @Transactional(noRollbackFor = ApiException.class)
    public void delete(String id, String revision, ObjectNode confirmation) {
        if (revision == null || revision.isBlank()) throw new ApiException(428, "REVISION_REQUIRED", "If-Match is required");
        Document doc = store.lock("media", id);
        // Check revision before exposing references or touching bytes.
        if (!doc.revision().equals(revision)) throw new ApiException(409, "VERSION_CONFLICT", "Resource changed");
        List<ObjectNode> refs = visibility.references(id);
        if (refs.stream().anyMatch(ref -> !"history".equals(ref.path("versionKind").asText()))) {
            ObjectNode fields = Jsons.object(); var array = fields.putArray("references"); refs.forEach(array::add);
            throw new ApiException(409, "MEDIA_IN_USE", "Remove current references before deleting this file", fields);
        }
        if (!refs.isEmpty() && !(confirmation.path("confirmReferenced").asBoolean(false) && id.equals(confirmation.path("confirmation").path("mediaId").asText()))) {
            ObjectNode fields = Jsons.object(); var array = fields.putArray("references"); refs.forEach(array::add);
            throw new ApiException(409, "MEDIA_IN_USE", "File is referenced; explicit matching confirmation is required and historical recovery may have missing files", fields);
        }
        // Tombstone first. The file route cannot serve deleted or partially removed files.
        ObjectNode data = doc.data().deepCopy().put("status", "deleted").put("deletedAt", clock.instant().toString());
        store.update("media", id, revision, data);
        // Audit availability is checked before any irreversible filesystem operation.
        audit.record("media.delete", id, "succeeded", Jsons.object().put("mediaId", id));
        try {
            Path dir = directory(id);
            for (String variant : List.of("original", "display", "thumbnail")) Files.deleteIfExists(dir.resolve(variant));
            Files.deleteIfExists(dir);
        } catch (IOException e) {
            // The tombstone stays committed. Cleanup failure is visible to the administrator.
            Document latest = store.find("media", id).orElseThrow();
            ObjectNode failed = latest.data().deepCopy().put("status", "delete_failed").put("lastError", "File cleanup failed; retry deletion");
            store.update("media", id, latest.revision(), failed);
            audit.record("media.cleanup", id, "failed", Jsons.object().put("mediaId", id));
            throw new ApiException(500, "MEDIA_DELETE_FAILED", "File cleanup failed; its unavailable state has been recorded");
        }
    }
    @Override public void validateReferences(ObjectNode version) {
        requireReady(MediaReferences.collect(version));
        if (version.hasNonNull("coverMediaId") && !require(version.path("coverMediaId").asText()).data().path("mime").asText().startsWith("image/")) throw invalid("Content cover must be an image");
    }
    public void requireReady(Set<String> ids) {
        for (String id : new TreeSet<>(ids)) {
            Document document;
            try {
                directory(id);
                document = org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive() ? store.lock("media", id) : require(id);
            } catch (ApiException error) {
                // A missing input reference is validation failure, not a missing URL target.
                if (error.getStatus() != 404) throw error;
                throw invalid("Referenced media does not exist");
            }
            if (!"ready".equals(document.data().path("status").asText())) throw invalid("Referenced media is not ready");
            verifyFiles(document);
        }
    }
    private void verifyFiles(Document document) {
        Set<String> names = new HashSet<>();
        try {
            for (JsonNode variant : document.data().path("variants")) {
                String name = variant.path("name").asText();
                if (!Set.of("original", "display", "thumbnail").contains(name) || !names.add(name)) throw invalid("Invalid media variants");
                Path file = directory(document.id()).resolve(name);
                if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) != variant.path("size").asLong(-1)) throw invalid("Referenced media file is missing or incomplete");
            }
            Set<String> required = document.data().path("mime").asText().startsWith("image/") ? Set.of("original", "display", "thumbnail") : Set.of("original");
            if (!names.containsAll(required)) throw invalid("Referenced media variants are incomplete");
        } catch (IOException error) { throw invalid("Referenced media file is unavailable"); }
    }
    @Override public void preflightContent(String contentId, ObjectNode version, String accessMode, Set<String> confirmed) {
        if (confirmed == null) throw new ApiException(400, "INVALID_REQUEST", "confirmPublicMediaIds must be a non-null set");
        validateReferences(version);
        Map<String, List<ObjectNode>> reasons = visibility.contentExposure(contentId, version, accessMode);
        Set<String> protectedReuse = new HashSet<>();
        if ("password".equals(accessMode)) {
            for (String id : MediaReferences.collect(version)) {
                List<ObjectNode> current = visibility.publicReasons(id);
                if (!current.isEmpty()) { reasons.computeIfAbsent(id, key -> new ArrayList<>()).addAll(current); protectedReuse.add(id); }
            }
        }
        preflight(reasons, confirmed, protectedReuse);
    }
    public void preflight(Map<String, List<ObjectNode>> proposedReasons, Set<String> confirmed) {
        preflight(proposedReasons, confirmed, Set.of());
    }
    public void preflight(Map<String, List<ObjectNode>> proposedReasons, Set<String> confirmed, Set<String> force) {
        if (confirmed == null) throw new ApiException(400, "INVALID_REQUEST", "confirmPublicMediaIds must be a non-null set");
        requireReady(proposedReasons.keySet());
        ObjectNode fields = Jsons.object(); var pending = fields.putArray("media");
        proposedReasons.forEach((id, reasons) -> {
            if (reasons.isEmpty()) throw invalid("Public media requires an actual reason");
            List<ObjectNode> current = visibility.publicReasons(id);
            boolean unchanged = reasons.stream().allMatch(current::contains);
            if ((!unchanged || force.contains(id)) && !confirmed.contains(id)) {
                ObjectNode item = pending.addObject().put("id", id); var array = item.putArray("publicReasons"); reasons.forEach(array::add);
            }
        });
        if (!pending.isEmpty()) throw new ApiException(409, "PUBLIC_MEDIA_CONFIRMATION_REQUIRED", "Confirm actual public media exposure", fields);
    }
    @Override @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY) public void recordPublicExposure(Set<String> ids) {
        for (String id : new TreeSet<>(ids)) {
            Document doc = store.lock("media", id);
            if (!"ready".equals(doc.data().path("status").asText()) || visibility.publicReasons(id).isEmpty()) throw new ApiException(409, "STATE_CONFLICT", "Only currently exposed ready media may be recorded");
            verifyFiles(doc);
            if (!doc.data().path("everPublic").asBoolean()) store.update("media", id, doc.revision(), doc.data().deepCopy().put("everPublic", true));
        }
    }
    public ObjectNode publicMedia(String id) {
        Document doc = require(id);
        if (!"ready".equals(doc.data().path("status").asText())) throw new ApiException(404, "NOT_FOUND", "Media is unavailable");
        return Jsons.object().put("id", id).put("url", "/api/v1/media/" + id + "/file").put("mime", doc.data().path("mime").asText());
    }
    public record FileData(byte[] bytes, String mime, String name) {}
    public FileData file(String id, String variant, String context, HttpServletRequest request) {
        Document doc = require(id);
        if (!"ready".equals(doc.data().path("status").asText())) throw new ApiException(404, "NOT_FOUND", "Media is unavailable");
        if (!visibility.canRead(id, context, request)) throw new ApiException(403, "MEDIA_FORBIDDEN", "Media is not accessible");
        if (!Set.of("original", "display", "thumbnail").contains(variant)) throw new ApiException(400, "INVALID_VARIANT", "Invalid media variant");
        JsonNode metadata = null;
        for (JsonNode candidate : doc.data().path("variants")) if (variant.equals(candidate.path("name").asText())) metadata = candidate;
        if (metadata == null) throw new ApiException(404, "NOT_FOUND", "Variant is unavailable");
        try { return new FileData(Files.readAllBytes(directory(id).resolve(variant)), metadata.path("mime").asText(), doc.data().path("name").asText()); }
        catch (IOException e) { throw new ApiException(404, "MEDIA_FILE_MISSING", "Media file is missing"); }
    }
    private Path directory(String id) {
        if (!id.matches("m_[A-Za-z0-9_-]+")) throw new ApiException(404, "NOT_FOUND", "Media not found");
        return root.resolve(id);
    }
    public Document require(String id) { directory(id); return store.find("media", id).orElseThrow(() -> new ApiException(404, "NOT_FOUND", "Media not found")); }
    private void checkDescription(String value) { if (value != null && value.length() > 4000) throw invalid("Description exceeds 4000 characters"); }
    private ApiException invalid(String message) { return new ApiException(422, "VALIDATION_FAILED", message); }
}
