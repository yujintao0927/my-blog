'use client';
import { createContext, useContext } from 'react';
import type { Session } from '@/lib/types';
export type AdminAuth = {
  session: Session | null; busy: boolean; error?: unknown; expired: boolean;
  login: (username: string, password: string) => Promise<void>;
};
export const AdminAuthContext = createContext<AdminAuth | null>(null);
export function useAdminAuth() {
  const value = useContext(AdminAuthContext);
  if (!value) throw new Error('AdminAuthContext is required');
  return value;
}
