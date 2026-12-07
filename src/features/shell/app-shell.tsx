"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, LogOut, MoreHorizontal, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CofounderDock, useCofounderState } from "@/features/cofounder/dock";
import { ActivityProvider, useActivity } from "@/lib/client/activity";
import { api } from "@/lib/client/api";
import { useApprovals, useOverview, useSession } from "@/lib/client/queries";
import { cycleTheme } from "@/lib/client/theme";
import { ClientOnly } from "@/ui/client-only";
import { cn } from "@/ui/cn";
import { Skeleton } from "@/ui/skeleton";
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger } from "@/ui/menu";
import { toast } from "@/ui/toast";
import { CommandPalette } from "./command-palette";
import { FloatingSidebar, useSidebarLock } from "./floating-sidebar";
import { activeKey, ALL_NAV } from "./nav";
import { useGlobalShortcuts } from "./shortcuts";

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
  const openPalette = useCallback(() => setPalette(true), []);
  const cofounder = useCofounderState(companyId);
  const toggleCofounder = cofounder.toggle;
  const openers = useMemo(() => ({ palette: openPalette, cofounder: toggleCofounder }), [openPalette, toggleCofounder]);
  useGlobalShortcuts(companyId, openers);
  const current = activeKey(pathname, companyId);
  const inboxCount = useInboxCount(companyId);
  const overview = useOverview(companyId);
  const paused = overview.data?.spend.paused;

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* Floating sidebar (tablet and desktop): hidden until the pointer reaches the left edge */}
      <FloatingSidebar
        companyId={companyId}
        current={current}
        inboxCount={inboxCount}
        paused={!!paused}
        onOpenPalette={openPalette}
        header={<CompanySwitcher companyId={companyId} />}
        footer={<UserMenu companyId={companyId} />}
      />

      {/* Top bar (mobile) */}
      <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-paper/95 px-4 backdrop-blur md:hidden">
        <div className="min-w-0 flex-1">
          <CompanySwitcher companyId={companyId} compact />
        </div>
        <button aria-label="Open command palette" onClick={() => setPalette(true)} className="inline-flex h-9 w-9 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2">
          <Search size={17} />
        </button>
      </header>

      <main id="main" tabIndex={-1} data-cofounder={cofounder.open ? "open" : "closed"} className="workspace-main min-w-0 pb-36 focus:outline-none md:pb-16">
        <PageTransition section={current}>
          <ClientOnly fallback={<PageFallback />}>{children}</ClientOnly>
        </PageTransition>
      </main>

      {/* Bottom bar (mobile) */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {ALL_NAV.map((item) => {
          const active = current === item.key;
          const count = item.key === "inbox" ? inboxCount : 0;
          return (
            <Link key={item.key} href={item.href(companyId)} aria-current={active ? "page" : undefined} className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] transition-colors duration-150", active ? "text-ink" : "text-ink-3")}>
              <item.icon size={18} aria-hidden />
              {item.label}
              {count > 0 ? <span className="absolute right-[26%] top-2 h-2 w-2 rounded-full bg-needs" aria-label={`${count} waiting`} /> : null}
            </Link>
          );
        })}
      </nav>

      {/* Cofounder: a floating panel on the right, on every page */}
      <Suspense fallback={null}>
        <CofounderDock companyId={companyId} state={cofounder} />
      </Suspense>

      <CommandPalette companyId={companyId} open={palette} onOpenChange={setPalette} />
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
  const lock = useSidebarLock();
  return (
    <MenuRoot onOpenChange={lock}>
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

function UserMenu({ companyId }: { companyId: string }) {
  const router = useRouter();
  const session = useSession();
  const signOut = useSignOut();
  const name = session.data?.user?.name ?? session.data?.user?.email ?? "You";
  const lock = useSidebarLock();
  return (
    <MenuRoot onOpenChange={lock}>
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
        <MenuItem onSelect={() => router.push(`/c/${companyId}/settings/usage`)}>Usage</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => void signOut()}>
          <LogOut size={14} aria-hidden /> Sign out
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}

/** A full page load (drops every cached query and open stream), used after signing out. */
export function hardNavigate(path: string) {
  window.location.replace(new URL(path, window.location.origin).href);
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await api.auth.logout();
    queryClient.clear();
    hardNavigate("/sign-in");
  }, [queryClient]);
}

/** Switching sections fades the new page up 4px. The first page and reduced motion get no animation. */
function PageTransition({ section, children }: { section: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef(section);
  useEffect(() => {
    if (previous.current === section) return;
    previous.current = section;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ref.current?.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" }
      ],
      { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
    );
  }, [section]);
  return <div ref={ref}>{children}</div>;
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
