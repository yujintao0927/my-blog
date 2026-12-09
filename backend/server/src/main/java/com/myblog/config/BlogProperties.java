package com.myblog.config;

import java.net.URI;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Set;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.core.env.Environment;

/** Custom application settings only; datasource binding remains Spring Boot's responsibility. */
@ConfigurationProperties(prefix = "blog")
public class BlogProperties implements InitializingBean {
    private final Environment environment;
    private String publicOrigin;
    private Boolean cookieSecure;
    private String dataDir;
    private String backupDir;
    @org.springframework.beans.factory.annotation.Autowired
    public BlogProperties(Environment environment) { this.environment = environment; }
    public String getPublicOrigin() { return publicOrigin; }
    public void setPublicOrigin(String value) { publicOrigin = value; }
    public Boolean getCookieSecure() { return cookieSecure; }
    public void setCookieSecure(Boolean value) { cookieSecure = value; }
    public String getDataDir() { return dataDir; }
    public void setDataDir(String value) { dataDir = value; }
    public String getBackupDir() { return backupDir; }
    public void setBackupDir(String value) { backupDir = value; }

    @Override public void afterPropertiesSet() {
        long profiles = Arrays.stream(environment.getActiveProfiles()).filter(Set.of("local", "test", "prod")::contains).count();
        require(profiles == 1, "Select exactly one of local, test, prod explicitly");
        URI origin;
        try { origin = URI.create(publicOrigin); }
        catch (RuntimeException ex) { throw new IllegalArgumentException("blog.public-origin must be an exact HTTP origin"); }
        require(Set.of("http", "https").contains(origin.getScheme()) && origin.getHost() != null
                && origin.getRawUserInfo() == null && origin.getRawQuery() == null && origin.getRawFragment() == null
                && origin.getRawPath().isEmpty(), "blog.public-origin must be an exact HTTP origin");
        require(cookieSecure != null, "blog.cookie-secure is required");
        require(dataDir != null && !dataDir.isBlank() && backupDir != null && !backupDir.isBlank(), "Storage paths are required");
        Path data = Path.of(dataDir).toAbsolutePath().normalize(), backups = Path.of(backupDir).toAbsolutePath().normalize();
        require(!data.startsWith(backups) && !backups.startsWith(data), "Storage paths must be independent");
        if (Arrays.asList(environment.getActiveProfiles()).contains("prod")) {
            require("https".equals(origin.getScheme()) && cookieSecure, "Production requires HTTPS and Secure cookies");
            require(Path.of(dataDir).isAbsolute() && Path.of(backupDir).isAbsolute(), "Production requires absolute storage paths");
            require("native".equals(environment.getProperty("server.forward-headers-strategy")), "Production requires the trusted proxy strategy");
            String url = environment.getProperty("spring.datasource.url", "");
            require(url.matches("jdbc:mysql://mysql:3306/[a-zA-Z0-9_]+(\\?.*)?") && !url.matches(".*(/my_blog_(dev|test_[^?]*))(\\?.*)?"),
                    "Production requires an internal MySQL database");
            String user = environment.getProperty("spring.datasource.username", "");
            require(user.matches("[a-zA-Z][a-zA-Z0-9_]*") && !"root".equalsIgnoreCase(user), "Production requires a dedicated database user");
            require(!environment.getProperty("spring.datasource.password", "").isBlank(), "Production database password is required");
        }
    }
    private static void require(boolean valid, String message) { if (!valid) throw new IllegalArgumentException(message); }
}
