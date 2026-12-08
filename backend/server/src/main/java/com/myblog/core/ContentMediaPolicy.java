package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Set;

public interface ContentMediaPolicy {
    void validateReferences(ObjectNode version);
    void preflightContent(String contentId, ObjectNode version, String accessMode, Set<String> confirmedPublicMediaIds);
    void recordPublicExposure(Set<String> ids);
}
