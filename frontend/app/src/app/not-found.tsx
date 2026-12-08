import Link from 'next/link';
export default function NotFound() {
  return <main id="main-content" className="app-page"><h1>未找到这页内容</h1><p>地址可能已变更，或内容暂不可访问。</p><Link href="/">回到桌面</Link></main>;
}
