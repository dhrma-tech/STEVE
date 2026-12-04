"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Usage } from "@/contracts/domain";
import { Page, PageHeader, Section, useCompanyId } from "@/features/page";
import { errorMessage } from "@/lib/client/api";
import { cents, tokens } from "@/lib/client/format";
import { useUsage } from "@/lib/client/queries";
import { Empty, ErrorNote } from "@/ui/empty";
import { Skeleton } from "@/ui/skeleton";
import { Segmented } from "@/ui/tabs";

export function UsageView() {
  const companyId = useCompanyId();
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const usage = useUsage(companyId, Number(days));
  const data = usage.data;
  return (
    <Page>
      <Link href={`/c/${companyId}/settings`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Settings
      </Link>
      <PageHeader
        className="mt-3"
        title="Usage"
        description="What the agents spent on models, by day, department, agent and model."
        actions={<Segmented label="Period" value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />}
      />
      {usage.error ? <div className="mt-6"><ErrorNote message={errorMessage(usage.error)} onRetry={() => void usage.refetch()} /></div> : null}
      {!data && !usage.error ? <Skeleton className="mt-8 h-72 w-full" /> : null}
      {data ? (
        <>
          <dl className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label={`Last ${days} days`} value={cents(data.totalCents)} />
            <Stat label="Today" value={cents(data.todayCents)} sub={`of ${cents(data.dailyBudgetCents)} budget`} />
            <Stat label="Tokens" value={tokens(data.totalTokens)} />
            <Stat label="Per day, average" value={cents(data.totalCents / Math.max(1, data.byDay.length))} />
          </dl>
          {data.totalCents === 0 ? (
            <Empty title="No spend in this period." className="mt-4">Spend appears here once departments run work on a model.</Empty>
          ) : (
            <>
              <Section title="Spend per day">
                <DailyBars days={data.byDay} />
              </Section>
              <div className="grid gap-x-12 md:grid-cols-3">
                <Breakdown title="By department" rows={data.byDepartment} />
                <Breakdown title="By agent" rows={data.byAgent} />
                <Breakdown title="By model" rows={data.byModel} />
              </div>
            </>
          )}
        </>
      ) : null}
    </Page>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-micro uppercase tracking-[0.06em] text-ink-3">{label}</dt>
      <dd className="mt-1 font-display text-[1.75rem] leading-none text-ink">{value}</dd>
      {sub ? <dd className="mt-1 text-small text-ink-3">{sub}</dd> : null}
    </div>
  );
}

/** One series, magnitude over time: bars in the chart hue, a recessive grid, a tooltip per day, a table view. */
function DailyBars({ days }: { days: Usage["byDay"] }) {
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at the container's real width so axis text stays at 11px on any screen.
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry!.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const max = Math.max(1, ...days.map((d) => d.costCents));
  const nice = niceCeil(max);
  const height = 220;
  const pad = { top: 8, right: 0, bottom: 22, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const slot = plotW / Math.max(1, days.length);
  const barW = Math.max(2, slot - 2);
  const ticks = [0, 0.5, 1].map((t) => t * nice);
  const label = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const every = Math.ceil(days.length / Math.max(2, Math.floor(width / 110)));
  const hovered = hover !== null ? days[hover] : null;

  return (
    <div className="py-4">
      <div ref={box} className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="block max-w-full" role="img" aria-label={`Spend per day. Highest ${cents(max)}.`} onMouseLeave={() => setHover(null)}>
          {ticks.map((tick) => {
            const y = pad.top + plotH - (tick / nice) * plotH;
            return (
              <g key={tick}>
                <line x1={pad.left} x2={width} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize={11} className="fill-[var(--ink-3)] font-mono">
                  {cents(tick)}
                </text>
              </g>
            );
          })}
          {days.map((day, index) => {
            const h = (day.costCents / nice) * plotH;
            const x = pad.left + index * slot + 1;
            const y = pad.top + plotH - h;
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={day.date}>
                {h > 0 ? (
                  <path
                    d={`M${x},${pad.top + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${pad.top + plotH} Z`}
                    fill="var(--chart-mark)"
                    opacity={hover === null || hover === index ? 1 : 0.45}
                  />
                ) : null}
                {/* The hit target is the whole column, not the bar. */}
                <rect x={pad.left + index * slot} y={pad.top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(index)} />
                {index % every === 0 ? (
                  <text x={x + barW / 2} y={height - 6} textAnchor="middle" fontSize={11} className="fill-[var(--ink-3)]">
                    {label(day.date)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
        {hovered && hover !== null ? (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-control border border-line bg-surface px-2.5 py-1.5 text-small shadow-float"
            style={{ left: `${((pad.left + hover * slot + slot / 2) / width) * 100}%` }}
          >
            <p className="text-ink-3">{label(hovered.date)}</p>
            <p className="font-mono text-ink">{cents(hovered.costCents)}</p>
            <p className="font-mono text-ink-3">{tokens(hovered.tokens)} tokens</p>
          </div>
        ) : null}
      </div>
      <details className="mt-3 text-small">
        <summary className="cursor-pointer text-ink-3">Show as a table</summary>
        <table className="mt-2 w-full max-w-md">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">Spend</th>
              <th className="py-1 text-right font-medium">Tokens</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date} className="border-b border-line">
                <td className="py-1 text-ink-2">{label(day.date)}</td>
                <td className="py-1 text-right font-mono text-ink">{cents(day.costCents)}</td>
                <td className="py-1 text-right font-mono text-ink-2">{tokens(day.tokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function niceCeil(value: number): number {
  const exp = 10 ** Math.floor(Math.log10(value));
  const n = value / exp;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * exp;
}

/** Ranked bars with the value written beside each one (text in ink, the bar carries the magnitude). */
function Breakdown({ title, rows }: { title: string; rows: Usage["byDepartment"] }) {
  const sorted = [...rows].sort((a, b) => b.costCents - a.costCents).slice(0, 8);
  const max = Math.max(1, ...sorted.map((r) => r.costCents));
  return (
    <Section title={title}>
      {sorted.length === 0 ? <p className="py-3 text-small text-ink-3">Nothing yet.</p> : null}
      <ul className="flex flex-col gap-2.5 py-3">
        {sorted.map((row) => (
          <li key={row.key}>
            <div className="flex items-baseline justify-between gap-2 text-small">
              <span className="truncate text-ink">{row.label}</span>
              <span className="shrink-0 font-mono text-ink-2">{cents(row.costCents)}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-chart" style={{ width: `${(row.costCents / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
