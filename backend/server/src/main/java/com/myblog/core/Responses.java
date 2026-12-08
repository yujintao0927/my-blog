package com.myblog.core;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;

public final class Responses {
    private Responses() {}
    public static ObjectNode data(ObjectNode value) {
        return Jsons.object().set("data", value.deepCopy());
    }
    public static ObjectNode page(List<ObjectNode> items, int page, int pageSize, int total) {
        ObjectNode value = Jsons.object();
        var array = value.putArray("items");
        items.forEach(item -> array.add(item.deepCopy()));
        ObjectNode result = data(value);
        result.putObject("page").put("number", page).put("size", pageSize).put("total", total);
        return result;
    }
    /** Internal/admin projection only; protected content needs an explicit public projection. */
    public static ObjectNode resource(Document document) {
        return document.data().deepCopy().put("id", document.id()).put("revision", document.revision());
    }
}
