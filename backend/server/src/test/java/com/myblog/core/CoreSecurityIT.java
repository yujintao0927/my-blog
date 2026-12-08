package com.myblog.core;
import java.net.URI;
import java.net.http.*;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import static org.assertj.core.api.Assertions.*;
class CoreSecurityIT extends MySqlIntegrationSupport {
 @LocalServerPort int port;
 @Test void everyAdminPathRequiresAuthentication() throws Exception {
  for (String path : new String[]{"/api/v1/admin/session", "/api/v1/admin/exports/unknown/download", "/api/v1/admin/unmapped"}) {
   var response=HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path)).GET().build(),HttpResponse.BodyHandlers.ofString());
   assertThat(response.statusCode()).as(path).isEqualTo(401);
  }
 }
 @Test void loginRejectsCrossOriginBeforeCredentialCheck() throws Exception {
  var response=HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/admin/session")).header("Origin","https://attacker.invalid").header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString("{\"username\":\"admin\",\"password\":\"invalid\"}")).build(),HttpResponse.BodyHandlers.ofString());
  assertThat(response.statusCode()).isEqualTo(403);
  assertThat(response.body()).doesNotContain("invalid\"", "passwordHash");
 }
}
