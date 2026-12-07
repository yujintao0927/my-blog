import { Home } from '@/components/public/home';
import { publicSeed } from '@/lib/public-server';
import { publicCard, type PublicSite, type PublicProfile } from '@/lib/public';
import type { PublicCard } from '@/lib/types';
export const metadata = {title: '桌面'};
export default async function Page() {
  const [site, profile, featured] = await Promise.all([publicSeed<PublicSite>('/site'), publicSeed<PublicProfile>('/profile'), publicSeed<{items: PublicCard[]}>('/contents?featured=true&sort=featuredOrder&page=1&pageSize=100')]);
  const ids = [...new Set(site.data?.homeSections?.filter(section => section.enabled).flatMap(section => section.items.map(item => item.id)) || [])];
  const responses = await Promise.all(ids.map(id => publicSeed<PublicCard>(`/contents/${encodeURIComponent(id)}`)));
  const failure = responses.find(response => response.error && response.status !== 404);
  const selection = {ids, data: failure ? undefined : {items: responses.flatMap(response => response.data ? [publicCard(response.data)] : [])}, error: failure?.error};
  return <Home initial={{site, profile, featured, selection}} />;
}
