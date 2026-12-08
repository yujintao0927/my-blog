package com.myblog.core;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;

public final class Jsons {
    private static final ObjectMapper MAPPER = new ObjectMapper().findAndRegisterModules();
    private Jsons() {}
    public static ObjectNode object() { return MAPPER.createObjectNode(); }
    public static ObjectNode copy(ObjectNode value) { return value.deepCopy(); }
    public static String id(String prefix) { return prefix + UUID.randomUUID().toString().replace("-", ""); }
}
