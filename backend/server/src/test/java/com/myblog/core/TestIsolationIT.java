package com.myblog.core;

import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.assertThat;

/** Exercise the real fixture lifecycle, including intentionally leftover rows. */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class TestIsolationIT extends MySqlIntegrationSupport {
    @Autowired DocumentStore store;
    @Autowired JdbcTemplate jdbc;
    private static final String KEY = "0".repeat(64);

    @Test @Order(1)
    void oneScenarioMayLeavePartialFixtureAndClaimRows() {
        store.create("content", "isolation-probe", Jsons.object().put("status", "published"));
        jdbc.update("INSERT INTO blog_idempotency(identity_key,payload_hash,expires_at) VALUES(?,?,TIMESTAMPADD(HOUR,1,CURRENT_TIMESTAMP(6)))", KEY, KEY);
        assertThat(store.find("content", "isolation-probe")).isPresent();
    }

    @Test @Order(2)
    void nextScenarioStartsWithoutPreviousContentOrIdempotencyClaims() {
        assertThat(store.find("content", "isolation-probe")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM blog_idempotency WHERE identity_key=?", Integer.class, KEY)).isZero();
    }
}
