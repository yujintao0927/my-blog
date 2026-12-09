package com.myblog;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.Clock;
@SpringBootApplication
@org.springframework.boot.context.properties.EnableConfigurationProperties(com.myblog.config.BlogProperties.class)
@org.springframework.scheduling.annotation.EnableScheduling
public class BlogApplication {
 public static void main(String[] args) {
  SpringApplication application = new SpringApplication(BlogApplication.class);
  boolean command = java.util.Arrays.stream(args).anyMatch(value -> value.startsWith("--blog.admin-command="));
  if (command) application.setWebApplicationType(org.springframework.boot.WebApplicationType.NONE);
  var context = application.run(args);
  if (command) context.close();
 }
 @Bean @ConditionalOnMissingBean(Clock.class)
 Clock clock() { return Clock.systemUTC(); }
 @Bean
 TransactionTemplate txTemplate(PlatformTransactionManager manager) {
  TransactionTemplate template = new TransactionTemplate(manager);
  template.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_READ_COMMITTED);
  return template;
 }
}
