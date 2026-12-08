package com.myblog.content;

import java.util.regex.Pattern;

/** Validation of stored Markdown, not an HTML renderer or a replacement for safe rendering. */
final class MarkdownSafety {
    private static final Pattern FENCE = Pattern.compile("^ {0,3}(`{3,}|~{3,})(.*)$");
    private static final Pattern HTML = Pattern.compile("(?is)</?[a-z][a-z0-9-]*(?:\\s[^>]*|\\s*/?)>");
    private static final Pattern UNSAFE_URL = Pattern.compile("(?im)(?:\\]\\s*\\(\\s*<?|^ {0,3}\\[[^\\]\\r\\n]+\\]:\\s*<?|<)\\s*(?:javascript|vbscript|data)\\s*:");
    private static final Pattern ENTITY = Pattern.compile("&#(x[0-9a-f]+|[0-9]+);?", Pattern.CASE_INSENSITIVE);

    private MarkdownSafety() { }

    static void validate(String markdown) {
        String prose = withoutCode(markdown);
        if (HTML.matcher(prose).find() || UNSAFE_URL.matcher(decodeEntities(prose)).find())
            throw new com.myblog.core.ApiException(422, "VALIDATION_FAILED", "Markdown 不支持原始 HTML 或不安全链接；代码示例请使用代码块或行内代码");
    }

    private static String withoutCode(String markdown) {
        StringBuilder prose = new StringBuilder();
        char fence = 0; int fenceLength = 0; boolean indented = false, blank = true;
        for (String line : markdown.split("\\R", -1)) {
            var match = FENCE.matcher(line);
            if (fence != 0) {
                if (match.matches() && match.group(1).charAt(0) == fence && match.group(1).length() >= fenceLength && match.group(2).isBlank()) fence = 0;
                prose.append('\n'); blank = true; continue;
            }
            if (match.matches() && (match.group(1).charAt(0) == '~' || !match.group(2).contains("`"))) {
                fence = match.group(1).charAt(0); fenceLength = match.group(1).length(); prose.append('\n'); continue;
            }
            if ((blank || indented) && (line.startsWith("    ") || line.startsWith("\t"))) {
                indented = true; prose.append('\n'); continue;
            }
            blank = line.isBlank(); if (!blank) indented = false;
            prose.append(line).append('\n');
        }
        StringBuilder result = new StringBuilder();
        for (String paragraph : prose.toString().split("\n[ \\t]*\n", -1)) result.append(withoutInlineCode(paragraph)).append("\n\n");
        return result.toString();
    }

    private static String withoutInlineCode(String text) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < text.length();) {
            if (text.charAt(i) == '\\' && i + 1 < text.length()) { out.append(text, i, i + 2); i += 2; continue; }
            if (text.charAt(i) != '`') { out.append(text.charAt(i++)); continue; }
            int end = i; while (end < text.length() && text.charAt(end) == '`') end++;
            int count = end - i, close = end;
            while (close < text.length()) {
                if (text.charAt(close) != '`') { close++; continue; }
                int run = close; while (run < text.length() && text.charAt(run) == '`') run++;
                if (run - close == count) break;
                close = run;
            }
            if (close == text.length()) { out.append(text, i, end); i = end; }
            else { out.append(' '); i = close + count; }
        }
        return out.toString();
    }

    private static String decodeEntities(String text) {
        var matcher = ENTITY.matcher(text); StringBuilder decoded = new StringBuilder();
        while (matcher.find()) {
            String value = matcher.group(1); String replacement = matcher.group();
            try {
                int point = value.startsWith("x") || value.startsWith("X") ? Integer.parseInt(value.substring(1), 16) : Integer.parseInt(value);
                if (Character.isValidCodePoint(point)) replacement = new String(Character.toChars(point));
            } catch (IllegalArgumentException ignored) { /* Invalid entities remain literal text. */ }
            matcher.appendReplacement(decoded, java.util.regex.Matcher.quoteReplacement(replacement));
        }
        matcher.appendTail(decoded);
        return decoded.toString().replace("&colon;", ":").replace("&Tab;", "").replace("&NewLine;", "").replaceAll("[\\x00-\\x09\\x0b\\x0c\\x0e-\\x1f\\x7f]", "");
    }
}
