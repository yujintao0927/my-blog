package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;

public record Document(String id, long version, ObjectNode data) {
    public String revision() { return "r" + version; }
}
