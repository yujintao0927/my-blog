'use client';
export default function ErrorPage({reset}: {reset: () => void}) {
  return <main id="main-content" className="app-page"><h1>这页暂时无法打开</h1><p>请稍后重试。</p><button onClick={reset}>重新加载</button><a href="/">回到桌面</a></main>;
}
