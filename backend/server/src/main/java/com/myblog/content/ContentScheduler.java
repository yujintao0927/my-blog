package com.myblog.content;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Component
@ConditionalOnProperty(name="blog.content.scheduler-enabled", havingValue="true", matchIfMissing=true)
public class ContentScheduler {
    private final ContentService contents;
    public ContentScheduler(ContentService contents) { this.contents = contents; }
    @Scheduled(fixedDelayString = "${blog.content.scheduler-delay-ms:15000}", initialDelayString = "${blog.content.scheduler-delay-ms:15000}")
    public void execute() { contents.runDueTasks(); }
    @Configuration
    @EnableScheduling
    static class Scheduling { }
}
