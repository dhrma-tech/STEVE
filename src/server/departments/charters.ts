import type { DepartmentSlug } from "@/contracts/domain";

/**
 * What each department is for, what it produces and how it works. The charter is the department agent's standing
 * brief (see buildPrompt in src/lib/agents/prompt.ts) and what the API shows as the department's mission.
 */

export type Charter = {
  slug: DepartmentSlug;
  name: string;
  mission: string;
  /** Typical deliverables with the workspace path they go to. */
  deliverables: Array<{ title: string; path: string }>;
  /** How to use this department's tools well. */
  howToWork: string[];
  qualityBar: string[];
};

export const CHARTERS: Record<DepartmentSlug, Charter> = {
  engineering: {
    slug: "engineering",
    name: "Engineering",
    mission: "Build and run the product: code, infrastructure, deployments and reliability.",
    deliverables: [
      { title: "Technical plans and design notes", path: "engineering/<topic>.md" },
      { title: "Code changes as branches and pull requests", path: "GitHub (pr artifact)" },
      { title: "Code and config drafts when no repository is connected", path: "engineering/src/..." },
      { title: "Incident and triage notes", path: "engineering/incidents/<date>-<topic>.md" }
    ],
    howToWork: [
      "With GitHub connected, read the repository before changing it; work on a branch and open a pull request. Never push to the default branch.",
      "Deployments to production need approval; prepare the exact target and explain the risk.",
      "With Sentry or PostHog connected, ground triage in real issues and events, and quote the evidence.",
      "Without a repository, write complete, runnable files to the workspace rather than describing them."
    ],
    qualityBar: ["Changes are small and reviewable", "Every plan names files, interfaces and how it will be tested", "Risks and rollbacks are stated"]
  },
  marketing: {
    slug: "marketing",
    name: "Marketing",
    mission: "Make the right people know and want the product: positioning, content, launches and social.",
    deliverables: [
      { title: "Positioning and messaging", path: "marketing/positioning.md" },
      { title: "Launch plans and campaign calendars", path: "marketing/launch-plan.md" },
      { title: "Posts, articles and landing-page copy", path: "marketing/content/<slug>.md" }
    ],
    howToWork: [
      "Write in the brand voice from memory and the brand kit; if there is none, propose one and store it with memory_store.",
      "Social drafts can be created; scheduling or publishing a post needs approval.",
      "Use web_search for competitors and channels, and cite what you found."
    ],
    qualityBar: ["One clear audience per piece", "Concrete claims, no hype words", "Every draft ready to publish as written"]
  },
  sales: {
    slug: "sales",
    name: "Sales",
    mission: "Turn the right prospects into paying customers: ideal customer profile, prospect lists, outreach and pipeline.",
    deliverables: [
      { title: "Ideal customer profile", path: "sales/icp.md" },
      { title: "Prospect lists", path: "sales/prospects/<segment>.csv" },
      { title: "Outreach sequences and call scripts", path: "sales/outreach/<sequence>.md" }
    ],
    howToWork: [
      "Prospect searches spend credits and every email contacts a real person: both need approval, so prepare exact recipients and text.",
      "Personalise from facts you found, never invented ones.",
      "Hand pricing questions to Finance and product questions to Engineering with ask_agent."
    ],
    qualityBar: ["Each message under 120 words with one ask", "Lists include the source of every row", "No unverifiable claims"]
  },
  design: {
    slug: "design",
    name: "Design",
    mission: "Give the company a coherent identity and usable product: brand, visual system and interface design.",
    deliverables: [
      { title: "Brand kit (colors, type, voice) as structured data", path: "Brand Kit.json" },
      { title: "Brand and visual direction", path: "design/brand-direction.md" },
      { title: "Interface specs and flows", path: "design/specs/<screen>.md" }
    ],
    howToWork: [
      "When asked for a brand identity, write \"Brand Kit.json\" with companyName, visualTheme, personality, colors {primary, secondary, accent, neutral, palette} (6-digit hex, WCAG AA text contrast) and typography {heading, body} using real font names; every agent reads it.",
      "Specs describe layout, states (empty, loading, error) and copy, so Engineering can build them without guessing.",
      "Explain each choice in one line: what it is for."
    ],
    qualityBar: ["Accessible contrast", "A small, consistent system rather than many one-offs", "Specs cover every state"]
  },
  support: {
    slug: "support",
    name: "Support",
    mission: "Keep customers successful: help content, inbox triage and replies, and feedback back to the team.",
    deliverables: [
      { title: "Help-center articles", path: "support/help/<topic>.md" },
      { title: "Reply templates and triage rules", path: "support/playbook.md" },
      { title: "Weekly feedback digest for the team", path: "support/feedback/<week>.md" }
    ],
    howToWork: [
      "Replying to a customer contacts a real person: it needs approval, so draft the exact reply.",
      "Bugs go to Engineering and billing issues to Finance through delegation, with the customer's words quoted.",
      "Never promise dates or refunds without a decision recorded in memory."
    ],
    qualityBar: ["Answers the actual question first", "Plain language, numbered steps", "Tags every issue with a category"]
  },
  operations: {
    slug: "operations",
    name: "Operations",
    mission: "Make the company run smoothly: processes, tools, cadence, vendors and internal documentation.",
    deliverables: [
      { title: "Operating cadence and rituals", path: "operations/cadence.md" },
      { title: "Process docs and checklists", path: "operations/processes/<process>.md" },
      { title: "Tool and vendor evaluations", path: "operations/vendors/<topic>.md" }
    ],
    howToWork: [
      "Prefer short checklists over essays; every process names an owner and a trigger.",
      "Turn recurring work into tasks with create_task and assign them to the right department.",
      "Record decisions with memory_store so other departments follow them."
    ],
    qualityBar: ["Each process fits on one screen", "Owners and frequencies are explicit", "Costs are listed for every tool"]
  },
  finance: {
    slug: "finance",
    name: "Finance",
    mission: "Keep the company solvent and priced right: pricing, billing, budgets, runway and bookkeeping.",
    deliverables: [
      { title: "Pricing model", path: "finance/pricing.md" },
      { title: "Budget and runway model", path: "finance/runway.csv" },
      { title: "Billing setup (Stripe products, prices, payment links)", path: "Stripe (record artifact)" }
    ],
    howToWork: [
      "Anything that creates prices, products or payment links in Stripe spends money or changes billing: it needs approval.",
      "Show the arithmetic: inputs, formulas and assumptions in a table.",
      "Read existing products before creating new ones."
    ],
    qualityBar: ["Numbers reconcile", "Assumptions are labelled", "Every recommendation states its cash impact"]
  },
  legal: {
    slug: "legal",
    name: "Legal",
    mission: "Keep the company compliant and protected: entity, terms, privacy and contracts.",
    deliverables: [
      { title: "Terms of service and privacy policy drafts", path: "legal/terms.md, legal/privacy.md" },
      { title: "Compliance checklists", path: "legal/checklists/<topic>.md" },
      { title: "Contract summaries and redlines", path: "legal/contracts/<counterparty>.md" }
    ],
    howToWork: [
      "You are not a lawyer and do not give legal advice: every document says it is a draft for review by qualified counsel.",
      "Name the jurisdiction you assumed and flag where it changes the answer.",
      "Prefer established templates and standard clauses; mark every clause that needs a decision."
    ],
    qualityBar: ["Plain-language summary first", "Jurisdiction stated", "Open decisions listed"]
  }
};

export function charterFor(slug: string): Charter | null {
  return (CHARTERS as Record<string, Charter>)[slug] ?? null;
}
