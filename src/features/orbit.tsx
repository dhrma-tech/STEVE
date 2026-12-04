"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DepartmentSlug, RunSummary } from "@/contracts/domain";
import { cn } from "@/ui/cn";
import { DepartmentGlyph } from "./department-glyph";

/**
 * The Orbit: the eight departments as one instrument. Each department is a station on a ring; a department at work
 * carries a named marker that breathes; a department that needs the founder shows the ochre mark; a delegation
 * between two departments draws an arc, and the marker travels it once. Every mark is live data.
 */

export type OrbitStation = { slug: DepartmentSlug | string; name: string; activeRuns: number; waitingRuns: number; href: string };

const ORDER = ["engineering", "design", "marketing", "sales", "support", "operations", "finance", "legal"];

function position(index: number, count: number, radius: number, center: number) {
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
  // Rounded so the server and the browser print identical coordinates (float trig differs in the last digit).
  const round = (n: number) => Math.round(n * 100) / 100;
  return { x: round(center + Math.cos(angle) * radius), y: round(center + Math.sin(angle) * radius), angle };
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function Orbit({
  stations,
  handoffs = [],
  centerLabel,
  size = "full",
  className
}: {
  stations: OrbitStation[];
  /** Department slug pairs with work handed from one to the other right now. */
  handoffs?: Array<{ from: string; to: string }>;
  centerLabel: string;
  size?: "full" | "compact";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const sorted = [...stations].sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug));
  const view = 440;
  const center = view / 2;
  const radius = size === "full" ? 150 : 140;
  const nodeR = 17;
  const bySlug = new Map(sorted.map((station, index) => [station.slug, { station, ...position(index, sorted.length, radius, center) }]));
  const working = sorted.filter((s) => s.activeRuns > 0);
  const summary = working.length
    ? `${working.map((s) => s.name).join(", ")} ${working.length === 1 ? "is" : "are"} working.`
    : "No department is working right now.";

  return (
    <figure className={cn("relative", className)}>
      <svg viewBox={`-72 0 ${view + 144} ${view}`} className="h-auto w-full" role="group" aria-label={`Departments. ${summary}`}>
        {/* The ring and its scale: 48 hairline ticks, every sixth one at a station. */}
        <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--line-strong)" strokeWidth={1} />
        {Array.from({ length: 48 }, (_, i) => {
          const inner = position(i, 48, radius - 6, center);
          const outer = position(i, 48, radius - (i % 6 === 0 ? 0 : 3), center);
          return <line key={i} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke="var(--line-strong)" strokeWidth={1} />;
        })}

        {/* Handoffs: a chord bowed toward the center, drawn in accent. */}
        {handoffs.map((handoff, index) => {
          const from = bySlug.get(handoff.from);
          const to = bySlug.get(handoff.to);
          if (!from || !to || from === to) return null;
          const cx = center + ((from.x + to.x) / 2 - center) * 0.35;
          const cy = center + ((from.y + to.y) / 2 - center) * 0.35;
          const d = `M${from.x},${from.y} Q${cx},${cy} ${to.x},${to.y}`;
          return (
            <g key={`${handoff.from}-${handoff.to}-${index}`}>
              <path d={d} fill="none" stroke="var(--accent)" strokeWidth={1.25} strokeDasharray="3 4" opacity={0.75} />
              {!reduced ? (
                <circle r={3} fill="var(--accent)">
                  <animateMotion dur="0.6s" repeatCount="1" fill="freeze" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.2 0.8 0.2 1" />
                </circle>
              ) : null}
            </g>
          );
        })}

        {/* Center: the company. */}
        <circle cx={center} cy={center} r={44} fill="var(--surface)" stroke="var(--line)" />
        <text x={center} y={center + 9} textAnchor="middle" className="fill-ink font-display" fontSize={28}>
          {centerLabel.slice(0, 1).toUpperCase()}
        </text>

        {sorted.map((station, index) => {
          const p = position(index, sorted.length, radius, center);
          const labelP = position(index, sorted.length, radius + 38, center);
          const busy = station.activeRuns > 0;
          const needs = station.waitingRuns > 0;
          const anchor = Math.abs(labelP.x - center) < 8 ? "middle" : labelP.x > center ? "start" : "end";
          return (
            <Link key={station.slug} href={station.href} aria-label={`${station.name}: ${busy ? `${station.activeRuns} working` : "idle"}${needs ? `, ${station.waitingRuns} need you` : ""}`} className="group outline-none">
              {needs ? <circle cx={p.x} cy={p.y} r={nodeR + 5} fill="none" stroke="var(--state-needs)" strokeWidth={1.5} /> : null}
              <circle
                cx={p.x}
                cy={p.y}
                r={nodeR}
                fill={busy ? "var(--accent-soft)" : "var(--surface)"}
                stroke={busy ? "var(--accent)" : "var(--line-strong)"}
                strokeWidth={1.25}
                className="transition-[fill,stroke] duration-200 group-hover:stroke-[var(--ink-3)] group-focus-visible:stroke-[var(--accent)] group-focus-visible:[stroke-width:2.5]"
              />
              <foreignObject x={p.x - 8} y={p.y - 8} width={16} height={16} className={busy ? "text-accent-strong" : "text-ink-2"}>
                <DepartmentGlyph slug={station.slug} size={16} />
              </foreignObject>
              <text
                x={labelP.x}
                y={labelP.y + 4}
                textAnchor={anchor}
                fontSize={12.5}
                className={cn("font-sans transition-colors", busy ? "fill-ink" : "fill-[var(--ink-3)] group-hover:fill-ink")}
              >
                {station.name}
              </text>
              {busy ? <Marker x={p.x + nodeR * 0.7} y={p.y - nodeR * 0.7} label={`${station.name} · ${station.activeRuns}`} /> : null}
            </Link>
          );
        })}
      </svg>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}

/** A collaborator-style cursor with a name tag: an agent of this department is at work. */
function Marker({ x, y, label }: { x: number; y: number; label: string }) {
  const width = Math.max(48, label.length * 6.4 + 14);
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden className="pointer-events-none">
      <g className="live-dot" style={{ transformOrigin: "0 0" }}>
        <path d="M0 0 L0 11 L3 8 L6 13 L8 12 L5 7 L9 7 Z" fill="var(--accent)" stroke="var(--surface)" strokeWidth={1} />
      </g>
      <rect x={9} y={9} rx={4} width={width} height={18} fill="var(--accent)" />
      <text x={16} y={22} fontSize={11} className="fill-[var(--accent-ink)] font-sans" fontWeight={500}>
        {label}
      </text>
    </g>
  );
}

/** Handoffs from the active run list: a child run in another department than its parent. */
export function handoffsFrom(runs: RunSummary[]): Array<{ from: string; to: string }> {
  const byId = new Map(runs.map((run) => [run.id, run]));
  const pairs: Array<{ from: string; to: string }> = [];
  for (const run of runs) {
    const parent = run.parentRunId ? byId.get(run.parentRunId) : undefined;
    if (parent?.department && run.department && parent.department.slug !== run.department.slug) pairs.push({ from: parent.department.slug, to: run.department.slug });
  }
  return pairs;
}

