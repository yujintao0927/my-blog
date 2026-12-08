package com.myblog.content;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.net.URI;
import java.util.function.Supplier;

@RestController
public class ContentController {
    private final ContentService content;
    private final ContentQueries queries;
    private final ObjectProvider<IdempotencyService> idempotency;
    public ContentController(ContentService content, ContentQueries queries, ObjectProvider<IdempotencyService> idempotency) {
        this.content = content; this.queries = queries; this.idempotency = idempotency;
    }
    @ModelAttribute public void privateResponses(HttpServletResponse response) { response.setHeader("Cache-Control", "private, no-store"); }

    @GetMapping("/api/v1/contents") public ObjectNode list(HttpServletRequest request) { return queries.list(request, false, false); }
    @GetMapping("/api/v1/contents/{id}") public ObjectNode metadata(@PathVariable String id, HttpServletRequest request) { return Responses.data(content.metadata(id, request)); }
    @GetMapping("/api/v1/contents/{id}/body") public ObjectNode body(@PathVariable String id, HttpServletRequest request) { return Responses.data(content.body(id, request)); }
    @GetMapping("/api/v1/contents/{id}/navigation") public ObjectNode navigation(@PathVariable String id, @RequestParam(required=false) String seriesId, HttpServletRequest request) { return Responses.data(queries.navigation(id, seriesId, request)); }
    @GetMapping("/api/v1/archives") public ObjectNode archives(HttpServletRequest request) { return queries.archives(request); }
    @PostMapping("/api/v1/contents/{id}/unlock") public ObjectNode unlock(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request, HttpServletResponse response) { return Responses.data(content.unlock(id, input.path("password").asText(null), request, response)); }
    @PostMapping("/api/v1/contents/{id}/reads") public ObjectNode reads(@PathVariable String id, HttpServletRequest request, HttpServletResponse response) { return Responses.data(content.read(id, request, response)); }
    @GetMapping("/api/v1/links/resolve") public ObjectNode resolve(@RequestParam String slug) { return Responses.data(content.resolve(slug)); }
    @GetMapping("/c/{slug}") public ResponseEntity<?> stable(@PathVariable String slug) {
        ObjectNode resolved = content.resolve(slug);
        if (resolved.path("redirected").asBoolean()) return ResponseEntity.status(308).location(URI.create(resolved.path("canonicalUrl").asText())).build();
        return ResponseEntity.ok().contentType(org.springframework.http.MediaType.TEXT_HTML).body(queries.metadataPage(slug));
    }
    @GetMapping(value="/rss.xml", produces="application/rss+xml;charset=UTF-8") public String rss(HttpServletRequest request) { return queries.rss(request); }
    @GetMapping(value="/sitemap.xml", produces="application/xml;charset=UTF-8") public String sitemap() { return queries.sitemap(); }

    @GetMapping("/api/v1/admin/contents") public ObjectNode adminList(HttpServletRequest request) { admin(request, false); return queries.list(request, true, false); }
    @PostMapping("/api/v1/admin/contents") public ResponseEntity<ObjectNode> create(@RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); return once(request, input, 201, () -> Responses.data(content.editable(content.create(input)))); }
    @GetMapping("/api/v1/admin/contents/{id}") public ObjectNode get(@PathVariable String id, HttpServletRequest request) { admin(request, false); return Responses.data(content.editable(content.editableDocument(id))); }
    @PatchMapping("/api/v1/admin/contents/{id}") public ObjectNode save(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); return Responses.data(content.editable(content.save(id, Requests.revision(request), input))); }
    @PostMapping("/api/v1/admin/contents/{id}/preview") public ObjectNode preview(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); return Responses.data(content.preview(id, Requests.revision(request), input)); }
    @PostMapping("/api/v1/admin/contents/{id}/publish") public ResponseEntity<ObjectNode> publish(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) {
        admin(request, true); return once(request, input, 200, () -> {
            Document doc = content.publish(id, Requests.revision(request), input);
            ObjectNode out = content.editable(doc); out.put("publishedVersionId", doc.data().path("publishedVersionId").asText()).put("historyVersionId", doc.data().path("publishedVersionId").asText()).put("url", "/c/" + doc.data().path("slug").asText());
            for (String field : java.util.List.of("publishedAt", "updatedAt")) out.set(field, doc.data().path("liveVersion").path(field)); return Responses.data(out);
        });
    }
    @PostMapping("/api/v1/admin/contents/{id}/withdraw") public ObjectNode withdraw(@PathVariable String id, HttpServletRequest request) { admin(request, true); ObjectNode out = content.editable(content.withdraw(id, Requests.revision(request))); out.putNull("schedule"); return Responses.data(out); }
    @PutMapping("/api/v1/admin/contents/{id}/access") public ObjectNode access(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); ObjectNode out = content.editable(content.access(id, Requests.revision(request), input)); out.put("credentialsRevoked", true); return Responses.data(out); }
    @DeleteMapping("/api/v1/admin/contents/{id}") public ObjectNode trash(@PathVariable String id, HttpServletRequest request) { admin(request, true); return Responses.data(content.editable(content.trash(id, Requests.revision(request)))); }
    @GetMapping("/api/v1/admin/schedules") public ObjectNode schedules(HttpServletRequest request) { admin(request, false); return queries.schedules(request); }
    @PutMapping("/api/v1/admin/contents/{id}/schedule") public ObjectNode schedule(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); return Responses.data(content.editable(content.putSchedule(id, Requests.revision(request), input))); }
    @DeleteMapping("/api/v1/admin/contents/{id}/schedule") public ObjectNode cancelSchedule(@PathVariable String id, HttpServletRequest request) { admin(request, true); ObjectNode out = content.editable(content.cancelSchedule(id, Requests.revision(request))); out.putNull("schedule"); return Responses.data(out); }
    @PostMapping("/api/v1/admin/contents/{id}/schedule/retry") public ResponseEntity<ObjectNode> retry(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) {
        admin(request, true); return once(request, input, 202, () -> Responses.data(content.editable(content.retrySchedule(id, Requests.revision(request), input))));
    }
    @GetMapping("/api/v1/admin/contents/{id}/versions") public ObjectNode versions(@PathVariable String id, HttpServletRequest request) { admin(request, false); return queries.versions(id, request); }
    @PostMapping("/api/v1/admin/contents/{id}/versions") public ResponseEntity<ObjectNode> saveVersion(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) {
        admin(request, true); return once(request, input, 200, () -> {
            Document doc = content.saveVersion(id, Requests.revision(request), input); Document version = content.versions(id).getFirst();
            return Responses.data(Jsons.object().put("versionId", version.id()).put("createdAt", version.data().path("createdAt").asText()).put("revision", doc.revision()));
        });
    }
    @GetMapping("/api/v1/admin/contents/{id}/versions/{versionId}") public ObjectNode version(@PathVariable String id, @PathVariable String versionId, HttpServletRequest request) { admin(request, false); return Responses.data(queries.version(id, versionId)); }
    @PostMapping("/api/v1/admin/contents/{id}/versions/{versionId}/restore") public ResponseEntity<ObjectNode> restoreVersion(@PathVariable String id, @PathVariable String versionId, @RequestBody(required=false) ObjectNode input, HttpServletRequest request) {
        admin(request, true); return once(request, input, 200, () -> { ObjectNode out = content.editable(content.restoreVersion(id, versionId, Requests.revision(request))); out.set("missingMediaIds", queries.version(id, versionId).path("missingMediaIds")); return Responses.data(out); });
    }
    @GetMapping("/api/v1/admin/trash") public ObjectNode trashList(HttpServletRequest request) { admin(request, false); return queries.list(request, true, true); }
    @PostMapping("/api/v1/admin/trash/{id}/restore") public ResponseEntity<ObjectNode> restoreTrash(@PathVariable String id, @RequestBody(required=false) ObjectNode input, HttpServletRequest request) { admin(request, true); return once(request, input, 200, () -> Responses.data(content.editable(content.restoreTrash(id, Requests.revision(request))))); }
    @DeleteMapping("/api/v1/admin/trash/{id}") public ResponseEntity<Void> purge(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); content.purge(id, Requests.revision(request), input.path("confirmation").path("contentId").asText()); return ResponseEntity.noContent().build(); }
    @GetMapping("/api/v1/admin/contents/{id}/links") public ObjectNode links(@PathVariable String id, HttpServletRequest request) { admin(request, false); return Responses.data(content.linkView(content.editableDocument(id))); }
    @PutMapping("/api/v1/admin/contents/{id}/links") public ObjectNode links(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { admin(request, true); return Responses.data(content.linkView(content.links(id, Requests.revision(request), input.path("slug").asText()))); }

    private void admin(HttpServletRequest request, boolean write) { content.requireAdmin(request, write); }
    private ResponseEntity<ObjectNode> once(HttpServletRequest request, ObjectNode payload, int status, Supplier<ObjectNode> action) {
        IdempotencyService service = idempotency.getIfAvailable();
        if (service == null) throw new ApiException(503, "TEMPORARILY_UNAVAILABLE", "幂等服务暂不可用");
        HttpResult result = service.executeResponse(request, payload == null ? Jsons.object() : payload,
            () -> new HttpResult(status, action.get(), java.util.Map.of()));
        var response = ResponseEntity.status(result.status()); result.headers().forEach(response::header);
        return response.body(result.body());
    }
}
