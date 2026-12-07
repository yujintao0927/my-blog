type TreeNode = {type: string; tagName?: string; value?: string; children?: TreeNode[]; properties?: Record<string, unknown>};
function plainText(node: TreeNode): string {return node.type === 'text' ? node.value ?? '' : node.children?.map(plainText).join('') ?? '';}
export function headingId(text: string) {return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');}
// Assign IDs to the parsed tree once, not in React render callbacks which StrictMode may call twice.
export function rehypeHeadingIds() {
  return (tree: TreeNode) => {
    const counts = new Map<string, number>();
    function walk(node: TreeNode) {
      if (/^h[1-6]$/.test(node.tagName ?? '')) {
        const base = headingId(plainText(node)) || 'section'; const count = counts.get(base) ?? 0;
        counts.set(base, count + 1); node.properties = {...node.properties, id: count ? `${base}-${count}` : base};
      }
      node.children?.forEach(walk);
    }
    walk(tree);
  };
}
