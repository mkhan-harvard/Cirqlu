'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { fetchMetrics } from '@/features/metrics';
import { signOut, StaffProvider, staffFrom, useAuth, type Staff } from '@/lib/auth';

import { Logo } from './logo';
import { Loading } from './ui';

type NavItem = {
  href: '/' | '/reports' | '/listings' | '/users' | '/orders' | '/activity' | '/settings';
  label: string;
  count?: number | undefined;
};

/** Every console page: signed in as staff, with the menu beside it. */
export function ConsoleShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const auth = useAuth();
  const staff = staffFrom(auth);

  useEffect(() => {
    // Signed out, or signed in without a staff role: the sign-in page explains.
    if (auth.status === 'signed-out' || (auth.status === 'signed-in' && !staff)) {
      router.replace('/sign-in');
    }
  }, [auth.status, staff, router]);

  if (!staff) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading label="Checking your sign-in…" />
      </div>
    );
  }
  return (
    <StaffProvider staff={staff}>
      <div className="flex min-h-screen">
        <Sidebar staff={staff} />
        <main className="min-w-0 flex-1 px-8 py-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </StaffProvider>
  );
}

function Sidebar({ staff }: { staff: Staff }) {
  const pathname = usePathname();
  // The queues' sizes, across every campus, kept fresh while the console is open.
  const attention = useQuery({
    queryKey: ['metrics', null, 1],
    queryFn: () => fetchMetrics(null, 1),
    refetchInterval: 30_000,
    select: (metrics) => metrics.attention,
  }).data;

  const items: NavItem[] = [
    { href: '/', label: 'Dashboard' },
    { href: '/reports', label: 'Reports', count: attention?.open_reports },
    { href: '/listings', label: 'Flagged listings', count: attention?.flagged_listings },
    {
      href: '/orders',
      label: 'Orders',
      count: attention ? attention.open_disputes + attention.held_handoffs : undefined,
    },
    { href: '/users', label: 'Accounts' },
    { href: '/activity', label: 'Activity' },
    { href: '/settings', label: 'Campuses and fees' },
  ];

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-zinc-200 bg-white px-4 py-6">
      <div className="px-2">
        <Logo />
        <p className="mt-1 text-xs font-medium tracking-wide text-zinc-500 uppercase">Console</p>
      </div>
      <nav aria-label="Console" className="mt-8 flex-1 space-y-1">
        {items.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium ${
                active ? 'bg-brand-50 text-brand-700' : 'text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              {item.label}
              {item.count ? (
                <span
                  className="rounded-full bg-zinc-900 px-2 text-xs leading-5 text-white"
                  aria-label={`${item.count} waiting`}
                >
                  {item.count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-2 border-t border-zinc-200 px-2 pt-4 text-sm">
        <p className="truncate text-zinc-900" title={staff.email}>
          {staff.email}
        </p>
        <p className="text-xs text-zinc-500 capitalize">{staff.role}</p>
        <button
          type="button"
          className="text-sm font-medium text-brand-700 hover:underline"
          onClick={() => void signOut()}
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
