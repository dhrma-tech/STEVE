import type { DepartmentSlug } from "@/contracts/domain";

/** One geometric mark per department, drawn on a 16-unit grid with the same 1.5 stroke as the icon set. */
const PATHS: Record<DepartmentSlug, string> = {
  engineering: "M6 4 2 8l4 4M10 4l4 4-4 4",
  marketing: "M3 13a2 2 0 1 0 0-.01M3 8a5 5 0 0 1 5 5M3 3a10 10 0 0 1 10 10",
  sales: "M2 12.5 6.5 8l3 3L14 5M10.5 5H14v3.5",
  design: "M10 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM7 8.5h6.5V14H7Z",
  support: "M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0ZM10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  operations: "M2 4h8M5.5 8H14M2 12h8",
  finance: "M3 13.5V9M8 13.5V3M13 13.5V6.5",
  legal: "M8 2.5v11M4.5 13.5h7M3 5h10M3 5l-1.5 4h3ZM13 5l-1.5 4h3Z"
};

export function DepartmentGlyph({ slug, size = 16, className }: { slug: string; size?: number; className?: string }) {
  const d = PATHS[slug as DepartmentSlug] ?? PATHS.operations;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={d} />
    </svg>
  );
}
