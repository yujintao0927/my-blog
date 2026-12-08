package com.myblog.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import static org.assertj.core.api.Assertions.assertThat;

class BlogPropertiesTest {
    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(BlogProperties.class)
    static class Config {}
    private final ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(Config.class)
            .withPropertyValues("spring.profiles.active=local", "blog.public-origin=http://127.0.0.1:3000",
                    "blog.cookie-secure=false", "blog.data-dir=runtime", "blog.backup-dir=backups");

    @Test void localAcceptsExplicitDevelopmentSettings() {
        runner.run(context -> assertThat(context).hasNotFailed());
    }
    @Test void invalidConfigurationFailsBeforeSchemaMigrationTouchesTheDatabase() {
        var datasource = org.mockito.Mockito.mock(javax.sql.DataSource.class);
        runner.withPropertyValues("blog.public-origin=https://example.test/path")
                .withBean(javax.sql.DataSource.class, () -> datasource)
                .withBean("schemaMigrations", com.myblog.core.SchemaMigrations.class)
                .run(context -> {
                    assertThat(context).hasFailed();
                    org.mockito.Mockito.verifyNoInteractions(datasource);
                });
    }
    @Test void missingOrAmbiguousProfileFails() {
        for (String profiles : new String[]{"", "local,prod"}) {
            runner.withPropertyValues("spring.profiles.active=" + profiles)
                    .run(context -> assertThat(context).hasFailed());
        }
    }
    @Test void invalidOriginAndOverlappingPathsFailWithoutEchoingValues() {
        for (String value : new String[]{"https://user:secret@example.test", "https://example.test/path"}) {
            runner.withPropertyValues("blog.public-origin=" + value).run(context -> {
                assertThat(context).hasFailed();
                assertThat(context.getStartupFailure()).hasStackTraceContaining("exact HTTP origin");
            });
        }
        runner.withPropertyValues("blog.backup-dir=runtime/backups").run(context -> assertThat(context).hasFailed());
    }
    @Test void productionRequiresHttpsSecureCookiesAbsolutePathsAndInternalDatabase() {
        var prod = runner.withPropertyValues("spring.profiles.active=prod", "blog.public-origin=https://example.test",
                "blog.cookie-secure=true", "blog.data-dir=" + java.nio.file.Path.of("runtime").toAbsolutePath(), "blog.backup-dir=" + java.nio.file.Path.of("backups").toAbsolutePath(),
                "spring.datasource.url=jdbc:mysql://mysql:3306/my_blog", "spring.datasource.username=blog", "spring.datasource.password=test-only",
                "server.forward-headers-strategy=native");
        prod.run(context -> assertThat(context).hasNotFailed());
        for (String invalid : new String[]{"blog.cookie-secure=false", "blog.public-origin=http://example.test",
                "blog.data-dir=relative", "spring.datasource.url=jdbc:mysql://localhost:3306/my_blog_dev",
                "spring.datasource.username=root", "spring.datasource.password=", "server.forward-headers-strategy=none"}) {
            prod.withPropertyValues(invalid).run(context -> assertThat(context).hasFailed());
        }
    }
}
