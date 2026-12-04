"use client";

/** Theme: "system" (default), "light" or "dark", stored per browser. Applied before paint by THEME_SCRIPT. */
export type ThemeChoice = "system" | "light" | "dark";
const KEY = "steve-theme";

export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem("${KEY}")||"system";var d=c==="dark"||(c==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){document.documentElement.dataset.theme="light";}})();`;

export function getTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: apply for this page only */
  }
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function cycleTheme(): ThemeChoice {
  const order: ThemeChoice[] = ["system", "light", "dark"];
  const next = order[(order.indexOf(getTheme()) + 1) % order.length]!;
  applyTheme(next);
  return next;
}
