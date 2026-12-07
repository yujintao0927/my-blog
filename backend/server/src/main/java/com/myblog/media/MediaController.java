package com.myblog.media;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

@RestController
@RequestMapping("/api/v1")
public class MediaController {
    private final MediaService media;
    public MediaController(MediaService media) { this.media = media; }
    @GetMapping("/admin/media") public ObjectNode list(@RequestParam(required=false) String kind, @RequestParam(required=false) String q, @RequestParam(required=false) String page, @RequestParam(required=false) String pageSize) {
        return media.list(kind, q, Requests.page(page), Requests.pageSize(pageSize));
    }
    @PostMapping(value="/admin/media", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ObjectNode upload(@RequestParam MultipartFile file, @RequestParam(required=false) String description) { return Responses.data(media.upload(file, description)); }
    @GetMapping("/admin/media/{id}") public ObjectNode get(@PathVariable String id) { return Responses.data(media.admin(id)); }
    @PatchMapping("/admin/media/{id}") public ObjectNode update(@PathVariable String id, @RequestBody ObjectNode patch, HttpServletRequest request) { return Responses.data(media.update(id, Requests.revision(request), patch)); }
    @DeleteMapping("/admin/media/{id}") public ResponseEntity<Void> delete(@PathVariable String id, @RequestBody(required=false) ObjectNode body, HttpServletRequest request) {
        media.delete(id, Requests.revision(request), body == null ? Jsons.object() : body);
        return ResponseEntity.noContent().build();
    }
    @RequestMapping(value="/media/{id}/file", method={RequestMethod.GET, RequestMethod.HEAD})
    public ResponseEntity<byte[]> file(@PathVariable String id, @RequestParam(defaultValue="original") String variant, @RequestParam(required=false) String contentId, HttpServletRequest request) {
        return MediaHttp.response(media.file(id, variant, contentId, request), request);
    }
}
