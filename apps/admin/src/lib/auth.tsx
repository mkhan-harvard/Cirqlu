'use client';

import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import type { AppRole } from '@cirqlu/shared';

import { isStaffRole, tokenRole, type StaffRole } from './staff';
import { supabase } from './supabase';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; session: Session; role: AppRole | null };

export type Staff = { userId: string; email: string; role: StaffRole };

const AuthContext = createContext<AuthState>({ status: 'loading' });
const StaffContext = createContext<Staff | null>(null);

function toState(session: Session | null): AuthState {
  return session
    ? { status: 'signed-in', session, role: tokenRole(session.access_token) }
    : { status: 'signed-out' };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    const client = supabase();
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) setState(toState(data.session));
    });
    const { data } = client.auth.onAuthStateChange((event, session) => {
      setState(toState(session));
      // Nothing one staff member loaded stays around for the next one.
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  return <AuthContext value={state}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  return use(AuthContext);
}

/** Provides the signed-in staff member to the console's pages. */
export function StaffProvider({ staff, children }: { staff: Staff; children: ReactNode }) {
  return <StaffContext value={staff}>{children}</StaffContext>;
}

/** The signed-in staff member. Only inside the console, behind its sign-in check. */
export function useStaff(): Staff {
  const staff = use(StaffContext);
  if (!staff) throw new Error('useStaff is only for pages behind the staff sign-in.');
  return staff;
}

export function staffFrom(state: AuthState): Staff | null {
  if (state.status !== 'signed-in' || !isStaffRole(state.role)) return null;
  return {
    userId: state.session.user.id,
    email: state.session.user.email ?? '',
    role: state.role,
  };
}

export async function signOut() {
  await supabase().auth.signOut();
}
