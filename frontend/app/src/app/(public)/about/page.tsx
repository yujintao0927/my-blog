import { About } from '@/components/public/about';
import { publicSeed } from '@/lib/public-server';
import type { PublicProfile } from '@/lib/public';
export async function generateMetadata() {const profile = (await publicSeed<PublicProfile>('/profile')).data; return {title: profile?.nickname || '关于', description: profile?.bio || null};}
export default async function Page() {return <main className="app-page public-page" id="main-content"><About initial={await publicSeed<PublicProfile>('/profile')} /></main>;}
