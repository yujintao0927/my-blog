export type ContentType = 'article' | 'note' | 'project';
export type PageInfo = {number: number; size: number; total: number};
export type ApiResponse<T> = {data: T; page?: PageInfo};
export type NamedItem = {id: string; name: string; slug?: string; revision?: string};
export type Media = {id: string; url?: string; mime?: string; description?: string};
export type PublicCard = {
  id: string; type: ContentType; typeName?: string; slug: string; url: string;
  title?: string; cover?: Media | null; summary?: string; category?: NamedItem | null;
  tags: NamedItem[]; publishedAt: string; updatedAt?: string; accessMode: 'public' | 'password';
  locked: boolean; readCount?: number;
};
export type Project = {
  name?: string; oneLineIntro?: string; backgroundMarkdown?: string;
  responsibilityMarkdown?: string; resultMarkdown?: string; techStack?: string[];
  projectPeriod?: string; sourceUrl?: string; demoUrl?: string;
};
export type WorkingCopy = {
  title?: string; coverMediaId?: string | null; categoryId?: string | null; tagIds?: string[];
  summary?: string; summaryPublic?: boolean; bodyMarkdown?: string; project?: Project;
  slug?: string; publishedAt?: string; showUpdatedAt?: boolean;
};
export type Schedule = {
  id: string; contentId?: string; status: string; publishAt: string; timeZone?: string;
  targetRevision?: string; lastError?: string; attempts?: number;
};
export type EditableContent = {
  id: string; type: ContentType; revision: string; status: 'draft' | 'published' | 'withdrawn' | 'trashed';
  workingCopy: WorkingCopy; liveVersion?: {id?: string; publishedAt?: string};
  hasUnpublishedChanges: boolean; accessMode: 'public' | 'password'; hasPassword: boolean;
  schedule?: Schedule | null; createdAt?: string; readCount?: number;
};
export type ReadableContent = PublicCard & {bodyMarkdown: string; media?: Media[]; project?: Project};
export type Session = {administrator: {username: string}; expiresAt: string; csrfToken: string};
export const typeLabels: Record<ContentType, string> = {article: '长文章', note: '短记录', project: '项目作品'};
