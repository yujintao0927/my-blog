import type { Media, PublicCard } from './types';

// Technical shapes aligned with backend/api/integration-shapes.md at 5032cba.
// Public projections are produced by the business API, never by exposing admin objects.
export type AdminHomeSection = {id: string; enabled: boolean; contentIds: string[]};
export type PublicHomeSection = {id: string; enabled: boolean; items: PublicCard[]};
export type NavigationEntry = {label: string; url: string};
export type AdminSite = {
  revision: string; name: string; description: string; iconMediaId?: string | null;
  shareImageMediaId?: string | null; navigation: NavigationEntry[]; homeSections: AdminHomeSection[];
  showReadCount?: boolean; timeZone?: string;
};
export type PublicSite = {
  name?: string; description?: string; icon?: Media; shareImage?: Media;
  navigation?: NavigationEntry[]; homeSections?: PublicHomeSection[]; showReadCount?: boolean;
};
export type PublicContact = {label: string; value: string};
export type AdminContact = PublicContact & {visible: boolean};
export type PublicExperience = {
  type: 'education' | 'internship' | 'work'; startDate?: string; endDate?: string;
  organization?: string; description?: string;
};
export type AdminExperience = PublicExperience & {visible: boolean};
export type ProfileField = 'avatar' | 'nickname' | 'bio' | 'location' | 'contacts' | 'socialLinks';
export type AdminProfile = {
  revision: string;
  fields: {avatar?: string | null; nickname?: string; bio?: string; location?: string;
    contacts?: AdminContact[]; socialLinks?: AdminContact[]};
  visibility: Partial<Record<ProfileField, boolean>>;
  experiences: AdminExperience[];
  resume: {mediaId?: string | null; downloadEnabled: boolean};
};
export type PublicProfile = {
  avatar?: Media; nickname?: string; bio?: string; location?: string;
  contacts?: PublicContact[]; socialLinks?: PublicContact[]; experiences?: PublicExperience[];
  resumeDownloadEnabled?: boolean;
};
