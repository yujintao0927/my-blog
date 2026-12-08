package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Set;

public interface ContentReader {
    ObjectNode publicCard(Document document, HttpServletRequest request);
    boolean canRead(Document document, HttpServletRequest request);
    Document publishedContent(String id);
    Set<String> references(ObjectNode version);
}
