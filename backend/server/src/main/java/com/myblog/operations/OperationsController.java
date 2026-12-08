package com.myblog.operations;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.security.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.file.Files;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin")
public class OperationsController {
    private final OperationsService operations;
    private final RestoreService restores;
    private final ExportService exports;
    private final AuthService auth;
    private final IdempotencyService idempotency;
    public OperationsController(OperationsService operations, RestoreService restores, ExportService exports,
            AuthService auth, IdempotencyService idempotency) {
        this.operations = operations; this.restores = restores; this.exports = exports; this.auth = auth; this.idempotency = idempotency;
    }

    @GetMapping("/audit-logs")
    ObjectNode audit(@RequestParam(required = false) String action, @RequestParam(required = false) String contentId,
            @RequestParam(required = false) String from, @RequestParam(required = false) String to,
            @RequestParam(required = false) String page, @RequestParam(required = false) String pageSize, HttpServletRequest request) {
        auth.requireAdmin(request);
        Instant fromTime = time(from); Instant toTime = time(to);
        if (fromTime != null && toTime != null && fromTime.isAfter(toTime)) { throw new ApiException(400, "INVALID_REQUEST", "Invalid audit time range"); }
        List<ObjectNode> all = operations.store.list("audit").stream().filter(doc -> action == null || action.equals(doc.data().path("action").asText()))
                .filter(doc -> contentId == null || contentId.equals(doc.data().path("targetId").asText()))
                .filter(doc -> fromTime == null || !Instant.parse(doc.data().path("occurredAt").asText()).isBefore(fromTime))
                .filter(doc -> toTime == null || !Instant.parse(doc.data().path("occurredAt").asText()).isAfter(toTime))
                .map(doc -> project(doc, "action", "targetId", "occurredAt", "result", "safeDetails"))
                .sorted(Comparator.comparing((ObjectNode node) -> node.path("occurredAt").asText()).reversed().thenComparing(node -> node.path("id").asText())).toList();
        return page(all, page, pageSize);
    }

    @GetMapping("/backups")
    ObjectNode backups(@RequestParam(required = false) String page, @RequestParam(required = false) String pageSize, HttpServletRequest request) {
        auth.requireAdmin(request);
        List<ObjectNode> all = operations.store.list("backup").stream()
                .map(doc -> project(doc, "createdAt", "status", "scope", "size", "lastError", "retentionClass"))
                .sorted(Comparator.comparing((ObjectNode node) -> node.path("createdAt").asText()).reversed()).toList();
        ObjectNode result = page(all, page, pageSize);
        ObjectNode data = (ObjectNode) result.path("data");
        var successful = all.stream().filter(item -> item.path("status").asText().equals("succeeded")).findFirst();
        if (successful.isPresent()) { data.put("lastSuccessAt", successful.get().path("createdAt").asText()); }
        else { data.putNull("lastSuccessAt"); }
        all.stream().filter(item -> item.path("status").asText().equals("failed")).findFirst().ifPresent(item ->
                data.set("lastFailure", Jsons.object().put("occurredAt", item.path("createdAt").asText()).put("lastError", item.path("lastError").asText())));
        data.putObject("policy").put("dailyDays", 7).put("weeklyWeeks", 4).put("timeZone", "Asia/Shanghai");
        return result;
    }

    @PostMapping("/backups/{backupId}/restore-check")
    ObjectNode check(@PathVariable String backupId, @RequestBody ObjectNode body, HttpServletRequest request) {
        var actor = auth.requireWrite(request);
        if (!body.path("currentPassword").isTextual()) { throw new ApiException(400, "INVALID_REQUEST", "Current password is required"); }
        return Responses.data(restores.check(backupId, body.path("currentPassword").asText(), actor.username()));
    }

    @PostMapping("/backups/{backupId}/restore")
    ResponseEntity<ObjectNode> restore(@PathVariable String backupId, @RequestBody ObjectNode body, HttpServletRequest request) {
        var actor = auth.requireWrite(request);
        if (!body.path("confirmationToken").isTextual() || !body.path("confirmOverwrite").isBoolean()) {
            throw new ApiException(400, "INVALID_REQUEST", "Restore confirmation fields are invalid");
        }
        String revision = request.getHeader("If-Match");
        if (revision != null && revision.startsWith("\"") && revision.endsWith("\"") && revision.length() > 1) { revision = revision.substring(1, revision.length() - 1); }
        final String expected = revision;
        ObjectNode replayPayload = body.deepCopy();
        if (expected != null) { replayPayload.put("expectedDataRevision", expected); }
        return response(idempotency.executeResponse(request, replayPayload, () -> new HttpResult(202,
                Responses.data(restores.accept(backupId, body.path("confirmationToken").asText(), body.path("confirmOverwrite").asBoolean(), expected, actor.username())), Map.of())));
    }

    @PostMapping("/exports")
    ResponseEntity<ObjectNode> export(@RequestBody ObjectNode body, HttpServletRequest request) {
        auth.requireWrite(request);
        return response(idempotency.executeResponse(request, body, () -> new HttpResult(202, Responses.data(exports.start(body)), Map.of())));
    }

    @GetMapping("/operations/{operationId}")
    ObjectNode operation(@PathVariable String operationId, HttpServletRequest request) {
        auth.requireAdmin(request);
        var operation = operations.operation(operationId);
        ObjectNode projected = project(operation, "kind", "status", "progress", "lastError", "expiresAt", "missingMediaIds");
        boolean downloadable = false;
        if (operation.data().path("kind").asText().equals("export") && operation.data().path("status").asText().equals("succeeded")) {
            try { downloadable = Files.isRegularFile(exports.download(operationId)); }
            catch (ApiException ex) { if (ex.getStatus() != 404 && ex.getStatus() != 409) { throw ex; } }
        }
        projected.put("downloadAvailable", downloadable);
        return Responses.data(projected);
    }

    @GetMapping("/exports/{operationId}/download")
    ResponseEntity<Resource> download(@PathVariable String operationId, HttpServletRequest request) {
        auth.requireAdmin(request);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/zip"))
                .cacheControl(CacheControl.noStore()).header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(operationId + ".zip").build().toString())
                .body(new FileSystemResource(exports.download(operationId)));
    }

    private static ObjectNode project(com.myblog.core.Document document, String... keys) {
        ObjectNode result = Jsons.object().put("id", document.id());
        for (String key : keys) { if (document.data().has(key)) { result.set(key, document.data().get(key).deepCopy()); } }
        return result;
    }
    private static ObjectNode page(List<ObjectNode> all, String page, String size) {
        int number = Requests.page(page); int count = Requests.pageSize(size);
        long start = (long) (number - 1) * count;
        List<ObjectNode> slice = start >= all.size() ? List.of() : all.subList((int) start, (int) Math.min(start + count, all.size()));
        return Responses.page(slice, number, count, all.size());
    }
    private static Instant time(String value) {
        if (value == null) { return null; }
        try { return Instant.parse(value); }
        catch (RuntimeException ex) { throw new ApiException(400, "INVALID_REQUEST", "Invalid audit timestamp"); }
    }
    private static ResponseEntity<ObjectNode> response(HttpResult result) {
        var builder = ResponseEntity.status(result.status()); result.headers().forEach(builder::header);
        return builder.body(result.body());
    }
}
