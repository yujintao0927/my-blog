import { About } from '@/components/public/about';
import { publicSeed } from '@/lib/public-server';
import type { PublicProfile } from '@/lib/public';
export const metadata = {title: '关于'};
export default async function Page() {return <main className="app-page public-page" id="main-content"><About initial={await publicSeed<PublicProfile>('/profile')} /></main>;}
