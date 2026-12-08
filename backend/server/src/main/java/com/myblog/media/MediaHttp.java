package com.myblog.media;
import com.myblog.core.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
public final class MediaHttp {
    private MediaHttp() {}
    public static ResponseEntity<byte[]> response(MediaService.FileData file, HttpServletRequest request) {
        int total = file.bytes().length, start = 0, end = total - 1;
        String range = request.getHeader("Range");
        HttpStatus status = HttpStatus.OK;
        if (range != null) {
            if (!range.matches("bytes=\\d*-\\d*") || range.equals("bytes=-")) throw new ApiException(416, "INVALID_RANGE", "Only one valid byte range is supported");
            try {
                String[] bounds = range.substring(6).split("-", -1);
                if (bounds[0].isEmpty()) { long suffix = Long.parseLong(bounds[1]); if (suffix <= 0) throw new NumberFormatException(); start = (int) Math.max(0, total - suffix); }
                else { long first = Long.parseLong(bounds[0]); if (first >= total) throw new NumberFormatException(); start = (int) first; if (!bounds[1].isEmpty()) end = (int) Math.min(total - 1L, Long.parseLong(bounds[1])); }
                if (start > end) throw new NumberFormatException();
            } catch (NumberFormatException e) { throw new ApiException(416, "INVALID_RANGE", "Unsatisfiable byte range"); }
            status = HttpStatus.PARTIAL_CONTENT;
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(file.mime()));
        headers.setContentDisposition((file.mime().startsWith("image/") ? ContentDisposition.inline() : ContentDisposition.attachment()).filename(file.name(), StandardCharsets.UTF_8).build());
        headers.set("X-Content-Type-Options", "nosniff"); headers.setCacheControl("private, no-store"); headers.set("Accept-Ranges", "bytes");
        headers.setContentLength(end - start + 1L);
        if (status == HttpStatus.PARTIAL_CONTENT) headers.set("Content-Range", "bytes " + start + "-" + end + "/" + total);
        return new ResponseEntity<>("HEAD".equals(request.getMethod()) ? null : Arrays.copyOfRange(file.bytes(), start, end + 1), headers, status);
    }
}
