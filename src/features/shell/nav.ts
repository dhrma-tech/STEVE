import { Bot, Home, Inbox, LayoutGrid, Settings, type LucideIcon } from "lucide-react";

export type NavItem = { key: string; label: string; href: (c: string) => string; icon: LucideIcon; shortcut: string };

/** The main places, top of the sidebar. Plans live on Home; outputs are a tab of Work; Cofounder is a panel. */
export const NAV: NavItem[] = [
  { key: "home", label: "Home", href: (c) => `/c/${c}`, icon: Home, shortcut: "G H" },
  { key: "inbox", label: "Inbox", href: (c) => `/c/${c}/inbox`, icon: Inbox, shortcut: "G I" },
  { key: "work", label: "Work", href: (c) => `/c/${c}/work`, icon: Bot, shortcut: "G W" },
  { key: "team", label: "Team", href: (c) => `/c/${c}/team`, icon: LayoutGrid, shortcut: "G D" }
];

/** Pinned to the bottom of the sidebar. */
export const SETTINGS_NAV: NavItem = { key: "settings", label: "Settings", href: (c) => `/c/${c}/settings`, icon: Settings, shortcut: "G S" };

export const ALL_NAV: NavItem[] = [...NAV, SETTINGS_NAV];

/** Which nav item a pathname belongs to. Plan pages belong to Home, output pages to Work. */
export function activeKey(pathname: string, companyId: string): string {
  const rest = pathname.replace(`/c/${companyId}`, "").split("/")[1] ?? "";
  if (rest === "" || rest === "plans") return "home";
  if (rest === "outputs") return "work";
  return rest;
}
