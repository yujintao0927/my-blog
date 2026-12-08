package com.myblog.core;

import com.myblog.security.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Other business workers replace the shared auth port for service-focused integration tests. */
class AuthOverrideIT extends MySqlIntegrationSupport {
    @MockitoBean AuthService auth;
    @Autowired AccountController accounts;
    @Test void sharedAuthPortCanBeReplacedWithoutBreakingApplicationWiring() {
        assertThat(mockingDetails(auth).isMock()).isTrue();
        assertThat(accounts).isNotNull();
    }
}
