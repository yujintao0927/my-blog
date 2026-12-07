package com.myblog.content;

import com.myblog.core.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.annotation.DirtiesContext;
import java.time.Duration;
import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={"blog.content.scheduler-enabled=true", "blog.content.scheduler-delay-ms=100"})
@Import(ContentLifecycleIT.Dependencies.class)
@DirtiesContext(classMode=DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named="BLOG_TEST_DB_URL", matches=".+")
class ContentBackgroundIT extends MySqlIntegrationSupport {
    @Autowired ContentService contents;
    @Autowired DocumentStore store;
    @Autowired ContentLifecycleIT.MutableClock clock;

    @Test void schedulerActuallyPublishesWithoutAnyBrowserOrManualRunDueCall() {
        var input = Jsons.object().put("type", "note"); input.putObject("workingCopy").put("bodyMarkdown", "background publication");
        Document doc = contents.create(input);
        contents.putSchedule(doc.id(), doc.revision(), Jsons.object().put("publishAt", clock.instant().plusSeconds(1).toString()));
        clock.advance(2);
        await().atMost(Duration.ofSeconds(5)).pollInterval(Duration.ofMillis(25)).untilAsserted(() -> {
            Document result = store.find("content", doc.id()).orElseThrow();
            assertThat(result.data().path("status").asText()).isEqualTo("published");
            assertThat(result.data().path("schedule").path("status").asText()).isEqualTo("succeeded");
        });
        assertThat(contents.versions(doc.id())).hasSize(1);
    }
}
