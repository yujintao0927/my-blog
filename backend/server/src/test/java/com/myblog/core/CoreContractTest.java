package com.myblog.core;

import com.myblog.security.Passwords;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.assertj.core.api.Assertions.*;

class CoreContractTest {
    @Test void paginationDefaultsAndBoundariesAreStrict() {
        assertThat(Requests.page(null)).isEqualTo(1);
        assertThat(Requests.pageSize(null)).isEqualTo(20);
        assertThat(Requests.pageSize("100")).isEqualTo(100);
        for (String value : List.of("0", "-1", "101", "", " 2", "1.5", "99999999999999")) {
            assertThatThrownBy(() -> Requests.pageSize(value)).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(400));
        }
    }
    @Test void revisionsAndCopiesDoNotSilentlyOverwriteResources() {
        var request = new MockHttpServletRequest();
        assertThatThrownBy(() -> Requests.revision(request)).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(428));
        request.addHeader("If-Match", "\"r12\"");
        assertThat(Requests.revision(request)).isEqualTo("r12");
        for (String invalid : List.of("r0", "abc", "W/\"r1\"", "r-1", "\"r1", "r999999999999999999999999")) {
            var bad = new MockHttpServletRequest(); bad.addHeader("If-Match", invalid);
            assertThatThrownBy(() -> Requests.revision(bad)).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(400));
        }
        var data = Jsons.object().put("name", "original");
        var doc = new Document("a", 12, data);
        var resource = Responses.resource(doc);
        resource.put("name", "changed");
        assertThat(doc.data().path("name").asText()).isEqualTo("original");
        assertThat(resource.path("revision").asText()).isEqualTo("r12");
        var page = Responses.page(List.of(resource), 1, 20, 1);
        assertThat(page.path("data").path("items")).hasSize(1);
        assertThat(page.path("page").path("total").asInt()).isEqualTo(1);
    }
    @Test void storageAndBackupDirectoriesMustBeIndependent() {
        assertThatThrownBy(() -> new StoragePaths(".data", ".data/backups")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new StoragePaths(".data", ".data")).isInstanceOf(IllegalArgumentException.class);
        assertThat(new StoragePaths(".data", ".backups").dataDir()).isNotEqualTo(new StoragePaths(".data", ".backups").backupDir());
    }
    @Test void bcryptIsSaltedAndRejectsTruncationAndWrongInputs() {
        var passwords = new Passwords();
        String hash = passwords.hash("a-content-password");
        assertThat(hash).startsWith("$2a$12$").isNotEqualTo(passwords.hash("a-content-password"));
        assertThat(passwords.matches("a-content-password", hash)).isTrue();
        assertThat(passwords.matches("wrong", hash)).isFalse();
        assertThat(passwords.matches("wrong", "not-a-hash")).isFalse();
        assertThatThrownBy(() -> passwords.hash("中".repeat(25))).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> Passwords.validate("short")).isInstanceOf(ApiException.class);
    }
}
