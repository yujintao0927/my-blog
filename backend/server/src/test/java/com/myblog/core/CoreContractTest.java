package com.myblog.core;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
class CoreContractTest {
 @Test void sharedRequestParserExists() { assertThatCode(() -> Class.forName("com.myblog.core.Requests")).doesNotThrowAnyException(); }
}
