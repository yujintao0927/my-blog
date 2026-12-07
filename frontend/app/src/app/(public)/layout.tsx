import Link from 'next/link';
import './public.css';
import { publicSeed, siteMetadata } from '@/lib/public-server';
import type { PublicSite } from '@/lib/public';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export async function generateMetadata() {return siteMetadata((await publicSeed<PublicSite>('/site')).data);}
export default function PublicLayout({children}: {children: React.ReactNode}) {return <div className="public-root">{children}<nav className="public-bottom" aria-label="站点导航"><Link href="/">桌面</Link><Link href="/articles">文章</Link><Link href="/notes">短记录</Link><Link href="/projects">项目</Link><Link href="/contents">归档</Link><Link href="/series">专题</Link><Link href="/about">关于</Link></nav></div>;}
