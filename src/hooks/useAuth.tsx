import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/supabase/client';
import type { Profile, UserRole } from '@/types';

export type Permission =
  | 'employees:write'
  | 'employees:delete'
  | 'salary:manage'
  | 'payslips:generate'
  | 'payslips:modify'
  | 'payslips:delete'
  | 'payslips:download'
  | 'bulk_upload:run'
  | 'bulk_upload:cancel'
  | 'settings:manage'
  | 'users:manage';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: [
    'employees:write',
    'employees:delete',
    'salary:manage',
    'payslips:generate',
    'payslips:modify',
    'payslips:delete',
    'payslips:download',
    'bulk_upload:run',
    'bulk_upload:cancel',
    'settings:manage',
    'users:manage',
  ],
  hr_admin: [
    'employees:write',
    'employees:delete',
    'salary:manage',
    'payslips:generate',
    'payslips:modify',
    'payslips:delete',
    'payslips:download',
    'bulk_upload:run',
    'bulk_upload:cancel',
    'settings:manage',
    'users:manage',
  ],
  payroll_manager: [
    'employees:write',
    'salary:manage',
    'payslips:generate',
    'payslips:download',
    'bulk_upload:run',
    'bulk_upload:cancel',
  ],
  hr_executive: [
    'employees:write',
    'payslips:generate',
    'payslips:download',
    'bulk_upload:run',
    'bulk_upload:cancel',
  ],
  viewer: ['payslips:download'],
};

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  role: UserRole;
  loading: boolean;
  can: (permission: Permission) => boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (data) setProfile(data as Profile);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        loadProfile(data.session.user.id).finally(() => {
          if (mounted) setLoading(false);
        });
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const role: UserRole = profile?.role ?? 'super_admin';

  const can = useCallback(
    (permission: Permission) => {
      return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
    },
    [role]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) await loadProfile(session.user.id);
  }, [session?.user, loadProfile]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role,
      loading,
      can,
      signOut,
      refreshProfile,
    }),
    [session, profile, role, loading, can, signOut, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

