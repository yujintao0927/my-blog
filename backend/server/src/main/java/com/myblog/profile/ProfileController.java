package com.myblog.profile;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myblog.core.*;
import com.myblog.media.MediaHttp;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class ProfileController {
    private final ProfileService service;
    public ProfileController(ProfileService service) { this.service = service; }
    @GetMapping("/profile") public ObjectNode profile() { return Responses.data(service.publicProfile()); }
    @GetMapping("/admin/profile") public ObjectNode adminProfile() { return Responses.data(service.adminProfile()); }
    @PatchMapping("/admin/profile") public ObjectNode updateProfile(@RequestBody ObjectNode input, HttpServletRequest request) { return Responses.data(service.updateProfile(Requests.revision(request), input)); }
    @GetMapping("/site") public ObjectNode site(HttpServletRequest request) { return Responses.data(service.publicSite(request)); }
    @GetMapping("/admin/site") public ObjectNode adminSite() { return Responses.data(service.adminSite()); }
    @PatchMapping("/admin/site") public ObjectNode updateSite(@RequestBody ObjectNode input, HttpServletRequest request) { return Responses.data(service.updateSite(Requests.revision(request), input)); }
    @RequestMapping(value="/resume/download", method={RequestMethod.GET, RequestMethod.HEAD}) public ResponseEntity<byte[]> resume(HttpServletRequest request) { return MediaHttp.response(service.resume(request), request); }
}
