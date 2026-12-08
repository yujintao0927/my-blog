package com.myblog.organization;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class OrganizationController {
    private final OrganizationService service;
    private final IdempotencyService idempotency;
    public OrganizationController(OrganizationService service, IdempotencyService idempotency) { this.service = service; this.idempotency = idempotency; }
    private String kind(String path) { return path.equals("categories") ? "category" : "tag"; }
    @GetMapping({"/categories", "/tags", "/admin/categories", "/admin/tags"})
    public ObjectNode taxonomy(HttpServletRequest request) { String uri = request.getRequestURI(); return Responses.data(service.taxonomy(kind(uri.substring(uri.lastIndexOf('/') + 1)), uri.contains("/admin/"))); }
    @PostMapping("/admin/{taxonomy:categories|tags}")
    public ResponseEntity<ObjectNode> create(@PathVariable String taxonomy, @RequestBody ObjectNode input, HttpServletRequest request) {
        return response(idempotency.executeResponse(request, input, () -> new HttpResult(201, Responses.data(service.createTaxonomy(kind(taxonomy), input)), java.util.Map.of())));
    }
    @PatchMapping("/admin/{taxonomy:categories|tags}/{id}")
    public ObjectNode update(@PathVariable String taxonomy, @PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { return Responses.data(service.updateTaxonomy(kind(taxonomy), id, Requests.revision(request), input)); }
    @DeleteMapping("/admin/{taxonomy:categories|tags}/{id}")
    public ResponseEntity<Void> delete(@PathVariable String taxonomy, @PathVariable String id, HttpServletRequest request) { service.deleteTaxonomy(kind(taxonomy), id, Requests.revision(request)); return ResponseEntity.noContent().build(); }
    @GetMapping("/admin/curation") public ObjectNode curation() { return Responses.data(service.curation()); }
    @PutMapping("/admin/curation") public ObjectNode curation(@RequestBody ObjectNode input, HttpServletRequest request) { return Responses.data(service.updateCuration(Requests.revision(request), input)); }
    @GetMapping({"/series", "/admin/series"}) public ObjectNode series(HttpServletRequest request, @RequestParam(required=false) String page, @RequestParam(required=false) String pageSize) { return service.seriesList(request.getRequestURI().contains("/admin/"), Requests.page(page), Requests.pageSize(pageSize)); }
    @GetMapping("/series/{id}") public ObjectNode publicSeries(@PathVariable String id, @RequestParam(required=false) String page, @RequestParam(required=false) String pageSize, HttpServletRequest request) { return service.publicSeries(id, Requests.page(page), Requests.pageSize(pageSize), request); }
    @GetMapping("/admin/series/{id}") public ObjectNode adminSeries(@PathVariable String id) { return Responses.data(service.adminSeries(id)); }
    @PostMapping("/admin/series") public ResponseEntity<ObjectNode> createSeries(@RequestBody ObjectNode input, HttpServletRequest request) {
        return response(idempotency.executeResponse(request, input, () -> new HttpResult(201, Responses.data(service.createSeries(input)), java.util.Map.of())));
    }
    @PatchMapping("/admin/series/{id}") public ObjectNode updateSeries(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { return Responses.data(service.updateSeries(id, Requests.revision(request), input)); }
    @PutMapping("/admin/series/{id}/members") public ObjectNode members(@PathVariable String id, @RequestBody ObjectNode input, HttpServletRequest request) { return Responses.data(service.members(id, Requests.revision(request), input)); }
    @DeleteMapping("/admin/series/{id}") public ResponseEntity<Void> deleteSeries(@PathVariable String id, HttpServletRequest request) { service.deleteSeries(id, Requests.revision(request)); return ResponseEntity.noContent().build(); }
    private ResponseEntity<ObjectNode> response(HttpResult result) { return ResponseEntity.status(result.status()).headers(headers -> result.headers().forEach(headers::set)).body(result.body()); }
}
