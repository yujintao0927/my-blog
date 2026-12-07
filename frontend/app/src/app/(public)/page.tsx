import { Home } from '@/components/public/home';
import { publicSeed } from '@/lib/public-server';
import type { PublicSite, PublicProfile } from '@/lib/public';
import type { PublicCard } from '@/lib/types';
export const metadata = {title: '桌面'};
export default async function Page() {
  const [site, profile, featured, projects] = await Promise.all([publicSeed<PublicSite>('/site'), publicSeed<PublicProfile>('/profile'), publicSeed<{items: PublicCard[]}>('/contents?featured=true&sort=featuredOrder&page=1&pageSize=100'), publicSeed<{items: PublicCard[]}>('/contents?type=project&page=1&pageSize=100')]);
  return <Home initial={{site, profile, featured, projects}} />;
}
