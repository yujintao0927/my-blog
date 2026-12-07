package com.myblog.security;

import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty("blog.admin-command")
public class AdminCommand implements ApplicationRunner {
    private final DatabaseAuthService auth;
    private final Environment environment;
    public AdminCommand(DatabaseAuthService auth, Environment environment) { this.auth = auth; this.environment = environment; }
    public void run(ApplicationArguments args) {
        auth.bootstrap(environment.getRequiredProperty("blog.admin-command"), System.getenv().getOrDefault("BLOG_ADMIN_USERNAME", "admin"), System.getenv("BLOG_ADMIN_PASSWORD"));
        System.out.println("Administrator command completed");
    }
}
