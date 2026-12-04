/**
 * The third-party services agents can use, and what each needs. One entry per integration tool module; nothing is
 * listed that no tool uses. Credentials live in the vault (`src/lib/security/vault.ts`) per company, with an
 * environment-variable fallback outside production (or with ALLOW_GLOBAL_TOOL_CREDENTIALS=1).
 */

export type CredentialField = { field: string; label: string; envVar: string; required: boolean };
export type SettingField = { field: string; label: string; envVar?: string; required: boolean; kind: "text" | "url" | "email"; placeholder?: string };

export type IntegrationProvider = {
  provider: string;
  label: string;
  category: string;
  description: string;
  /** Departments whose default agent gets these tools at setup. */
  departments: string[];
  credentials: CredentialField[];
  settings: SettingField[];
  /** The tools this integration unlocks (see src/lib/agents/tools/registry.ts). */
  tools: string[];
  /** A read-only tool that proves the credentials work, used by "Check". */
  checkTool: { name: string; input: Record<string, unknown> } | null;
};

export const INTEGRATIONS: IntegrationProvider[] = [
  {
    provider: "github",
    label: "GitHub",
    category: "Code",
    description: "Read repositories, create branches, push files and open pull requests.",
    departments: ["engineering"],
    credentials: [{ field: "token", label: "Personal access token", envVar: "GITHUB_TOKEN", required: true }],
    settings: [],
    tools: ["github_list_repos", "github_read_file", "github_create_branch", "github_push_file", "github_create_pr"],
    checkTool: { name: "github_list_repos", input: {} }
  },
  {
    provider: "vercel",
    label: "Vercel",
    category: "Hosting",
    description: "List and inspect deployments; trigger a deploy hook (always asks first).",
    departments: ["engineering"],
    credentials: [{ field: "token", label: "Access token", envVar: "VERCEL_TOKEN", required: true }],
    settings: [],
    tools: ["vercel_list_deployments", "vercel_get_deployment", "vercel_trigger_deploy"],
    checkTool: { name: "vercel_list_deployments", input: { limit: 1 } }
  },
  {
    provider: "supabase",
    label: "Supabase",
    category: "Database",
    description: "List tables, run read-only SQL freely (writes ask first) and create storage buckets.",
    departments: ["engineering"],
    credentials: [
      { field: "serviceRoleKey", label: "Service role key", envVar: "SUPABASE_SERVICE_ROLE_KEY", required: true },
      { field: "accessToken", label: "Management API token (for SQL)", envVar: "SUPABASE_ACCESS_TOKEN", required: false }
    ],
    settings: [
      { field: "projectRef", label: "Project ref", envVar: "SUPABASE_PROJECT_REF", required: true, kind: "text", placeholder: "abcdefghijklmnop" },
      { field: "url", label: "Project URL", envVar: "NEXT_PUBLIC_SUPABASE_URL", required: false, kind: "url", placeholder: "https://abcdefghijklmnop.supabase.co" }
    ],
    tools: ["supabase_list_tables", "supabase_run_query", "supabase_create_bucket"],
    checkTool: { name: "supabase_list_tables", input: {} }
  },
  {
    provider: "stripe",
    label: "Stripe",
    category: "Payments",
    description: "List products; create products, prices and payment links (always asks first).",
    departments: ["finance"],
    credentials: [{ field: "secretKey", label: "Secret key (use a test key first)", envVar: "STRIPE_SECRET_KEY", required: true }],
    settings: [],
    tools: ["stripe_list_products", "stripe_create_product", "stripe_create_price", "stripe_create_payment_link"],
    checkTool: { name: "stripe_list_products", input: { limit: 1 } }
  },
  {
    provider: "postiz",
    label: "Postiz",
    category: "Social",
    description: "Draft social posts and schedule them (publishing always asks first).",
    departments: ["marketing"],
    credentials: [{ field: "apiKey", label: "API key", envVar: "POSTIZ_API_KEY", required: true }],
    settings: [{ field: "apiUrl", label: "API URL", envVar: "POSTIZ_API_URL", required: false, kind: "url", placeholder: "https://app.postiz.com/api" }],
    tools: ["postiz_create_post", "postiz_schedule_post", "postiz_list_posts"],
    checkTool: { name: "postiz_list_posts", input: {} }
  },
  {
    provider: "email",
    label: "Email (Resend)",
    category: "Email",
    description: "Send email (always asks first) and list what was sent.",
    departments: ["sales"],
    credentials: [{ field: "apiKey", label: "Resend API key", envVar: "RESEND_API_KEY", required: true }],
    settings: [{ field: "fromAddress", label: "From address", envVar: "EMAIL_FROM_ADDRESS", required: false, kind: "email", placeholder: "hello@yourcompany.com" }],
    tools: ["email_send", "email_list_sent"],
    checkTool: { name: "email_list_sent", input: { limit: 1 } }
  },
  {
    provider: "apify",
    label: "Apify",
    category: "Research",
    description: "Find prospects and run scrapers (uses Apify credits, asks first).",
    departments: ["sales"],
    credentials: [{ field: "token", label: "API token", envVar: "APIFY_TOKEN", required: true }],
    settings: [],
    tools: ["apify_search_prospects", "apify_run_actor"],
    checkTool: null
  },
  {
    provider: "support",
    label: "Plain (support inbox)",
    category: "Support",
    description: "Read support threads; open and answer threads with customers (always asks first).",
    departments: ["support"],
    credentials: [{ field: "apiKey", label: "API key", envVar: "PLAIN_API_KEY", required: true }],
    settings: [{ field: "apiUrl", label: "API URL", envVar: "SUPPORT_API_URL", required: false, kind: "url", placeholder: "https://core-api.uk.plain.com/graphql/v1" }],
    tools: ["support_list_threads", "support_create_thread", "support_reply_to_thread"],
    checkTool: { name: "support_list_threads", input: { limit: 1 } }
  },
  {
    provider: "posthog",
    label: "PostHog",
    category: "Analytics",
    description: "Read recent product events.",
    departments: ["engineering"],
    credentials: [{ field: "apiKey", label: "Personal API key", envVar: "POSTHOG_API_KEY", required: true }],
    settings: [],
    tools: ["posthog_get_events"],
    checkTool: null
  },
  {
    provider: "sentry",
    label: "Sentry",
    category: "Monitoring",
    description: "Read unresolved issues.",
    departments: ["engineering"],
    credentials: [{ field: "authToken", label: "Auth token", envVar: "SENTRY_AUTH_TOKEN", required: true }],
    settings: [],
    tools: ["sentry_list_issues"],
    checkTool: null
  }
];

const BY_PROVIDER = new Map(INTEGRATIONS.map((entry) => [entry.provider, entry]));
const BY_TOOL = new Map(INTEGRATIONS.flatMap((entry) => entry.tools.map((tool) => [tool, entry] as const)));

export function integrationFor(provider: string): IntegrationProvider | null {
  return BY_PROVIDER.get(provider) ?? null;
}

/** The integration a tool belongs to, or null for STEVE's own tools (files, memory, delegation...). */
export function integrationForTool(toolName: string): IntegrationProvider | null {
  return BY_TOOL.get(toolName) ?? null;
}
