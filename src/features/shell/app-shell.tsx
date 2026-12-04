"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, LogOut, MoreHorizontal, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ActivityProvider, useActivity } from "@/lib/client/activity";
import { api } from "@/lib/client/api";
import { useApprovals, useOverview, useSession } from "@/lib/client/queries";
import { cycleTheme } from "@/lib/client/theme";
import { ClientOnly } from "@/ui/client-only";
import { cn } from "@/ui/cn";
import { DialogContent, DialogRoot } from "@/ui/dialog";
import { Kbd } from "@/ui/kbd";
import { Skeleton } from "@/ui/skeleton";
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger } from "@/ui/menu";
import { toast } from "@/ui/toast";
import { CommandPalette } from "./command-palette";
import { activeKey, NAV } from "./nav";
import { SHORTCUTS, useGlobalShortcuts } from "./shortcuts";

export function AppShell({ companyId, children }: { companyId: string; children: React.ReactNode }) {
  return (
    <ActivityProvider companyId={companyId}>
      <ShellFrame companyId={companyId}>{children}</ShellFrame>
    </ActivityProvider>
  );
}

function ShellFrame({ companyId, children }: { companyId: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const openers = useMemo(() => ({ palette: () => setPalette(true), help: () => setHelp(true) }), []);
  useGlobalShortcuts(companyId, openers);
  const current = activeKey(pathname, companyId);
  const inboxCount = useInboxCount(companyId);
  const overview = useOverview(companyId);
  const paused = overview.data?.spend.paused;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* Rail (tablet and desktop) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-paper md:flex">
        <div className="px-3 pt-3">
          <CompanySwitcher companyId={companyId} />
        </div>
        <div className="px-3 pt-3">
          <button
            onClick={() => setPalette(true)}
            className="flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-small text-ink-3 transition-colors hover:border-field/60 hover:text-ink-2"
          >
            <Search size={14} aria-hidden />
            <span className="flex-1 text-left">Go to or hand off…</span>
            <Kbd>⌘K</Kbd>
          </button>
        </div>
        <nav aria-label="Main" className="mt-4 flex flex-col gap-0.5 px-2">
          {NAV.map((item) => {
            const active = current === item.key;
            const count = item.key === "inbox" ? inboxCount : 0;
            return (
              <Link
                key={item.key}
                href={item.href(companyId)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex h-8 items-center gap-2.5 rounded-control px-2 text-small transition-colors",
                  active ? "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line)]" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                )}
              >
                <item.icon size={15} aria-hidden className={active ? "text-ink" : "text-ink-3 group-hover:text-ink-2"} />
                <span className="flex-1">{item.label}</span>
                {count > 0 ? (
                  <span className="rounded-full bg-needs-soft px-1.5 font-mono text-[0.6875rem] font-medium text-needs" aria-label={`${count} waiting`}>
                    {count}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-2 border-t border-line p-3">
          {paused ? (
            <Link href={`/c/${companyId}/settings`} className="flex items-center gap-2 rounded-control bg-needs-soft px-2 py-1.5 text-micro font-medium text-needs">
              <span className="h-1.5 w-1.5 rounded-full bg-needs" aria-hidden />
              Agents paused
            </Link>
          ) : null}
          <UserMenu companyId={companyId} onHelp={() => setHelp(true)} />
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-paper/95 px-4 backdrop-blur md:hidden">
        <div className="min-w-0 flex-1">
          <CompanySwitcher companyId={companyId} compact />
        </div>
        <button aria-label="Open command palette" onClick={() => setPalette(true)} className="inline-flex h-9 w-9 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2">
          <Search size={17} />
        </button>
      </header>

      <main id="main" tabIndex={-1} className="min-w-0 pb-20 focus:outline-none md:pb-0">
        <ClientOnly fallback={<PageFallback />}>{children}</ClientOnly>
      </main>

      {/* Bottom bar (mobile) */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.filter((n) => n.mobile).map((item) => {
          const active = current === item.key;
          const count = item.key === "inbox" ? inboxCount : 0;
          return (
            <Link key={item.key} href={item.href(companyId)} aria-current={active ? "page" : undefined} className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem]", active ? "text-ink" : "text-ink-3")}>
              <item.icon size={18} aria-hidden />
              {item.label}
              {count > 0 ? <span className="absolute right-[26%] top-2 h-2 w-2 rounded-full bg-needs" aria-label={`${count} waiting`} /> : null}
            </Link>
          );
        })}
        <MoreMenu companyId={companyId} current={current} />
      </nav>

      <CommandPalette companyId={companyId} open={palette} onOpenChange={setPalette} />
      <DialogRoot open={help} onOpenChange={setHelp}>
        <DialogContent title="Keyboard shortcuts">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-small">
            {SHORTCUTS.map(([key, what]) => (
              <div key={key} className="contents">
                <dt className="font-mono text-ink-2">{key}</dt>
                <dd className="text-ink">{what}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}

function useInboxCount(companyId: string) {
  const activity = useActivity();
  const approvals = useApprovals(companyId);
  if (activity.pending) return activity.pending.approvals + activity.pending.questions;
  return approvals.data?.items.length ?? 0;
}

function CompanySwitcher({ companyId, compact = false }: { companyId: string; compact?: boolean }) {
  const session = useSession();
  const router = useRouter();
  const current = session.data?.companies.find((c) => c.id === companyId);
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button className={cn("flex w-full items-center gap-2 rounded-control text-left hover:bg-surface-2", compact ? "h-9 px-1" : "h-10 px-2")}>
          <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-ink font-display text-[0.9rem] text-paper">
            {(current?.name ?? "S").slice(0, 1)}
          </span>
          <span className="min-w-0 flex-1 truncate text-small font-medium text-ink">{current?.name ?? "Company"}</span>
          <ChevronsUpDown size={14} className="text-ink-3" aria-hidden />
        </button>
      </MenuTrigger>
      <MenuContent align="start">
        <MenuLabel>Companies</MenuLabel>
        {(session.data?.companies ?? []).map((company) => (
          <MenuItem key={company.id} onSelect={() => router.push(company.status === "active" ? `/c/${company.id}` : `/start?company=${company.id}`)}>
            <span className="flex-1 truncate">{company.name}</span>
            {company.id === companyId ? <Check size={14} aria-label="Current" /> : null}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={() => router.push("/start")}>
          <Plus size={14} aria-hidden /> New company
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}

function UserMenu({ companyId, onHelp }: { companyId: string; onHelp: () => void }) {
  const session = useSession();
  const signOut = useSignOut();
  const name = session.data?.user?.name ?? session.data?.user?.email ?? "You";
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button className="flex h-9 w-full items-center gap-2 rounded-control px-1.5 text-left hover:bg-surface-2">
          <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-micro font-medium text-ink-2">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate text-small text-ink-2">{name}</span>
          <MoreHorizontal size={15} className="text-ink-3" aria-hidden />
        </button>
      </MenuTrigger>
      <MenuContent align="start">
        <MenuItem onSelect={() => toast(`Theme: ${cycleTheme()}`)}>Switch theme</MenuItem>
        <MenuItem onSelect={onHelp}>Keyboard shortcuts</MenuItem>
        <MenuItem onSelect={() => window.location.assign(`/c/${companyId}/settings`)}>Settings</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => void signOut()}>
          <LogOut size={14} aria-hidden /> Sign out
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}

function MoreMenu({ companyId, current }: { companyId: string; current: string }) {
  const router = useRouter();
  const more = NAV.filter((n) => !n.mobile);
  const active = more.some((n) => n.key === current);
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem]", active ? "text-ink" : "text-ink-3")}>
          <MoreHorizontal size={18} aria-hidden />
          More
        </button>
      </MenuTrigger>
      <MenuContent align="end">
        {more.map((item) => (
          <MenuItem key={item.key} onSelect={() => router.push(item.href(companyId))}>
            <item.icon size={14} aria-hidden /> {item.label}
          </MenuItem>
        ))}
      </MenuContent>
    </MenuRoot>
  );
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await api.auth.logout();
    queryClient.clear();
    window.location.assign("/sign-in");
  }, [queryClient]);
}

function PageFallback() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8" role="status">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-9 w-64" />
      <Skeleton className="mt-4 h-4 w-96 max-w-full" />
      <Skeleton className="mt-8 h-24 w-full" />
    </div>
  );
}
