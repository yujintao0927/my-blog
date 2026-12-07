package com.myblog;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.Clock;
@SpringBootApplication
public class BlogApplication {
 public static void main(String[] args) { SpringApplication.run(BlogApplication.class,args); }
 @Bean @ConditionalOnMissingBean(Clock.class)
 Clock clock() { return Clock.systemUTC(); }
 @Bean
 TransactionTemplate txTemplate(PlatformTransactionManager manager) { return new TransactionTemplate(manager); }
}
