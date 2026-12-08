type TreeNode = {type: string; tagName?: string; value?: string; children?: TreeNode[]; properties?: Record<string, unknown>};
function plainText(node: TreeNode): string {return node.type === 'text' ? node.value ?? '' : node.children?.map(plainText).join('') ?? '';}
export function headingId(text: string) {return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');}
// Assign IDs to the parsed tree once, not in React render callbacks which StrictMode may call twice.
export function rehypeHeadingIds(options: {prefix: string}) {
  return (tree: TreeNode) => {
    const counts = new Map<string, number>();
    const used = new Set<string>();
    const ids = new Map<string, string>();
    function walk(node: TreeNode) {
      if (/^h[1-6]$/.test(node.tagName ?? '')) {
        const base = headingId(plainText(node)) || 'section'; let count = counts.get(base) ?? 0;
        let local = count ? `${base}-${count}` : base;
        while (used.has(local)) {count++; local = `${base}-${count}`;}
        const id = `${options.prefix}-${local}`;
        used.add(local); counts.set(base, count + 1); ids.set(local, id); node.properties = {...node.properties, id};
      }
      node.children?.forEach(walk);
    }
    walk(tree);
    function scopeLinks(node: TreeNode) {
      const href = node.properties?.href;
      if (node.tagName === 'a' && typeof href === 'string' && href.startsWith('#')) {
        try {const id = ids.get(decodeURIComponent(href.slice(1))); if (id) node.properties!.href = `#${id}`;} catch { /* Leave malformed fragments to the URL sanitizer. */ }
      }
      node.children?.forEach(scopeLinks);
    }
    scopeLinks(tree);
  };
}
