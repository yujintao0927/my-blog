import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {title: {default: '我的桌面', template: '%s · 我的桌面'}, description: '文字、记录与作品'};
export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="zh-CN"><body><a className="skip-link" href="#main-content">跳到主要内容</a>{children}</body></html>;
}
