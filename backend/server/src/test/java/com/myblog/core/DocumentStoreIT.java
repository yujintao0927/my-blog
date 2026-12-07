package com.myblog.core;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;

class DocumentStoreIT extends MySqlIntegrationSupport {
    @Autowired JdbcTemplate jdbc;

    @Test void documentTableExistsInRealMysql() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='blog_documents'", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT VERSION()", String.class)).doesNotContain("H2");
    }
}
