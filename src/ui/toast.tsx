"use client";

import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { cn } from "./cn";

type Toast = { id: number; message: string; tone: "info" | "error"; action?: { label: string; onClick: () => void } };

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function toast(message: string, options: { tone?: "info" | "error"; action?: Toast["action"]; durationMs?: number } = {}) {
  const item: Toast = { id: ++seq, message, tone: options.tone ?? "info", action: options.action };
  toasts = [...toasts.slice(-3), item];
  emit();
  setTimeout(() => dismiss(item.id), options.durationMs ?? (item.tone === "error" ? 8000 : 4500));
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function Toaster() {
  const items = useSyncExternalStore(subscribe, () => toasts, () => toasts);
  return (
    <div aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed bottom-20 right-4 z-[60] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2 max-md:bottom-36">
      {items.map((item) => (
        <div
          key={item.id}
          role={item.tone === "error" ? "alert" : "status"}
          className={cn("enter pointer-events-auto flex items-start gap-3 rounded-panel border bg-surface p-3 text-small shadow-float", item.tone === "error" ? "border-fail/40" : "border-line")}
        >
          <p className={cn("flex-1", item.tone === "error" ? "text-fail" : "text-ink")}>{item.message}</p>
          {item.action ? (
            <button onClick={() => { item.action!.onClick(); dismiss(item.id); }} className="font-medium text-accent-strong">
              {item.action.label}
            </button>
          ) : null}
          <button aria-label="Dismiss" onClick={() => dismiss(item.id)} className="text-ink-3 hover:text-ink">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
