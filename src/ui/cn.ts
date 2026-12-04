import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Our type scale names (text-body, text-small, ...) are font sizes, not colors: tell tailwind-merge so that
// `text-small text-ink-2` keeps both classes.
const merge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["display-xl", "display-l", "display-m", "title", "body", "small", "micro"] }] } }
});

export function cn(...values: ClassValue[]) {
  return merge(clsx(values));
}
