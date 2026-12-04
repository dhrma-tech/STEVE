import { Bot, FileText, Inbox, LayoutGrid, MessageSquare, Orbit, Settings, Sun, Workflow } from "lucide-react";

export type NavItem = { key: string; label: string; href: (c: string) => string; icon: typeof Sun; shortcut: string; mobile: boolean };

export const NAV: NavItem[] = [
  { key: "today", label: "Today", href: (c) => `/c/${c}`, icon: Sun, shortcut: "G T", mobile: true },
  { key: "inbox", label: "Inbox", href: (c) => `/c/${c}/inbox`, icon: Inbox, shortcut: "G I", mobile: true },
  { key: "work", label: "Work", href: (c) => `/c/${c}/work`, icon: Bot, shortcut: "G W", mobile: true },
  { key: "plans", label: "Plans", href: (c) => `/c/${c}/plans`, icon: Workflow, shortcut: "G P", mobile: false },
  { key: "outputs", label: "Outputs", href: (c) => `/c/${c}/outputs`, icon: FileText, shortcut: "G O", mobile: true },
  { key: "canvas", label: "Canvas", href: (c) => `/c/${c}/canvas`, icon: Orbit, shortcut: "G V", mobile: false },
  { key: "team", label: "Team", href: (c) => `/c/${c}/team`, icon: LayoutGrid, shortcut: "G D", mobile: false },
  { key: "cofounder", label: "Cofounder", href: (c) => `/c/${c}/cofounder`, icon: MessageSquare, shortcut: "G C", mobile: false },
  { key: "settings", label: "Settings", href: (c) => `/c/${c}/settings`, icon: Settings, shortcut: "G S", mobile: false }
];

/** Which nav item a pathname belongs to. */
export function activeKey(pathname: string, companyId: string): string {
  const rest = pathname.replace(`/c/${companyId}`, "").split("/")[1] ?? "";
  return rest === "" ? "today" : rest;
}
