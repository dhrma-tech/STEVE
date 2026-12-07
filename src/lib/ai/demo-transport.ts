/**
 * A scripted stand-in for the Anthropic Messages API at the HTTP boundary (development and tests only).
 *
 * It answers `POST /v1/messages` with a real server-sent event stream in the API's format, so the official SDK, its
 * stream parser, the engine, tools, policy, persistence and streaming to the browser all run unchanged. Each answer is
 * decided by a "brain" from the request (system prompt, tools offered, conversation so far). The default brain plays a
 * plausible team: the Chief of Staff proposes a plan across every department, each department writes its deliverable
 * with `write_file` and hands off, the Reviewer passes the work, and single-shot calls get a short text answer.
 *
 * Every text it writes says it is demo output. It is never used in production (see anthropic-client.ts).
 */

export type ScriptedToolUse = { name: string; input: Record<string, unknown> };
export type ScriptedAnswer = { text?: string; toolCalls?: ScriptedToolUse[]; inputTokens?: number; outputTokens?: number };

export type ModelRequest = {
  model: string;
  system: string;
  tools: string[];
  messages: Array<{ role: string; content: unknown }>;
  /** How many assistant turns the conversation already has. */
  turn: number;
  /** The first user message as text. */
  request: string;
  /** Tool results returned in the last user message. */
  lastResults: Array<{ toolUseId: string; content: string }>;
};

export type Brain = (request: ModelRequest) => ScriptedAnswer;

export const DEMO_MARK = "_Demo output from the scripted model (no ANTHROPIC_API_KEY set)._";

const DEPARTMENTS = ["Engineering", "Marketing", "Sales", "Design", "Support", "Operations", "Finance", "Legal"] as const;

const DELIVERABLES: Record<string, { path: string; title: string; body: (request: string) => string }> = {
  engineering: {
    path: "engineering/technical-plan.md",
    title: "Technical plan",
    body: (r) => `# Technical plan\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n## Architecture\n- Next.js app on Vercel, Postgres on Supabase.\n- Auth with GitHub OAuth; Stripe for billing.\n\n## Milestones\n1. Landing page and waitlist (2 days)\n2. Core workflow MVP (1 week)\n3. Billing and onboarding (3 days)\n\n## Risks\n- Scope creep on the MVP; cut to one workflow.`
  },
  marketing: {
    path: "marketing/launch-plan.md",
    title: "Launch plan",
    body: (r) => `# Launch plan\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n## Positioning\nFor small teams who lose hours to manual reporting, we turn raw data into a weekly brief.\n\n## Channels\n- Founder posts on LinkedIn and X (3 per week)\n- Product Hunt launch in week 3\n- Two guest posts in niche newsletters\n\n## Launch post (draft)\n> Today we're opening the waitlist...`
  },
  sales: {
    path: "sales/outreach-sequence.md",
    title: "Outreach sequence",
    body: (r) => `# Outreach sequence\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n## Ideal customer\nOps leads at 20–200 person SaaS companies.\n\n## Sequence\n1. Day 1 — short email: the problem in one line, a 2-minute demo link.\n2. Day 4 — follow-up with a customer story.\n3. Day 9 — break-up email.\n\nEmails are drafts: sending needs approval.`
  },
  design: {
    path: "design/brand-direction.md",
    title: "Brand direction",
    body: (r) => `# Brand direction\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n- Personality: calm, precise, trustworthy\n- Primary #1F4E79, accent #E8A33D, neutral #F4F2EE\n- Type: Inter for UI, Source Serif for long-form\n- Logo: a single wordmark, no symbol at launch\n\n## Brand kit\n\n\`\`\`json\n${JSON.stringify({ companyName: "The company", colors: { primary: "#1F4E79", accent: "#E8A33D", neutral: "#F4F2EE" }, typography: { heading: "Source Serif", body: "Inter" } }, null, 2)}\n\`\`\``
  },
  support: {
    path: "support/help-center-outline.md",
    title: "Help center outline",
    body: (r) => `# Help center outline\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n1. Getting started (connect a data source, first report)\n2. Billing and plans\n3. Troubleshooting imports\n\n## Response targets\nFirst reply within 4 business hours.`
  },
  operations: {
    path: "operations/operating-cadence.md",
    title: "Operating cadence",
    body: (r) => `# Operating cadence\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n- Monday: weekly plan and metrics review\n- Daily: 10-minute async standup\n- Friday: ship notes and retro\n\n## Tools\nLinear for work, Notion for docs, Slack for chat.`
  },
  finance: {
    path: "finance/pricing-and-runway.md",
    title: "Pricing and runway",
    body: (r) => `# Pricing and runway\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n| Plan | Price | Seats |\n|---|---|---|\n| Starter | $29/mo | 3 |\n| Team | $99/mo | 15 |\n\nRunway at current burn ($6k/month): 14 months.\nCreating Stripe products needs approval.`
  },
  legal: {
    path: "legal/launch-checklist.md",
    title: "Legal launch checklist",
    body: (r) => `# Legal launch checklist\n\n${DEMO_MARK}\n\n**Request:** ${r}\n\n- Delaware C-corp via Stripe Atlas\n- Terms of service and privacy policy (template, then counsel review)\n- DPA for customers processing personal data\n\nThis is not legal advice; have counsel review before launch.`
  }
};

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        const b = block as { type?: string; text?: string; content?: unknown };
        if (b.type === "text") return b.text ?? "";
        if (b.type === "tool_result") return textOf(b.content);
        return "";
      })
      .join("\n");
  }
  return "";
}

/** Which department an agent belongs to, from the first line of its system prompt. */
export function departmentOf(system: string): string | null {
  const head = system.split("\n").slice(0, 3).join(" ");
  const found = DEPARTMENTS.find((name) => new RegExp(`\\b${name}\\b`).test(head));
  return found ? found.toLowerCase() : null;
}

/** The team's demo behaviour (see the file comment). */
export const defaultBrain: Brain = (req) => {
  const has = (name: string) => req.tools.includes(name);

  // Single-shot calls: chat replies and company documents.
  if (req.tools.length === 0) {
    if (/Write the business plan for this company|You write a founder.s first business plan/.test(req.system)) {
      return {
        text: `# Business plan\n\n${DEMO_MARK}\n\n## Product\n${req.request.slice(0, 600)}\n\n## Customer\nSmall and mid-size teams with the problem above.\n\n## Business model\nMonthly subscription, two plans.\n\n## Go to market\nFounder-led sales and content, then a public launch.\n\n## First 90 days\n1. Ship the MVP to 10 design partners.\n2. Reach 20 paying customers.\n3. Decide on the second channel from the data.`
      };
    }
    // Cofounder sees the screen the founder has open; the demo says so, so the page context is visible without a key.
    const screen = /<current_page>\nScreen: ([^\n(]+)/.exec(req.system)?.[1]?.trim();
    const seeing = screen ? `I can see you are on ${screen}. ` : "";
    return {
      text: `${DEMO_MARK}\n\n${seeing}Here is what I would do next: start a goal for the team, or give a department one clear instruction. I can see the company's runs and outputs once they exist.\n\n\`/goal Prepare a launch plan for our first public release\``
    };
  }

  // The Chief of Staff planning a goal: one step per department, design and engineering first.
  if (has("propose_plan")) {
    if (req.turn > 0) return { text: "The plan is proposed for your review." };
    const slugs = [...req.system.matchAll(/\b(engineering|marketing|sales|design|support|operations|finance|legal)-default\b/g)].map((m) => m[0]);
    const available = new Set(slugs);
    // The goal itself, without the planning instructions that follow it in the request.
    const goal = (/goal:\s*([^\n]+?)(?:\s+Make a plan\b|\n|$)/i.exec(req.request)?.[1] ?? req.request.split("\n")[0] ?? req.request).slice(0, 300);
    const step = (dept: string, dependsOn: string[], review = false) => ({
      key: dept,
      title: DELIVERABLES[dept]!.title,
      description: `${DELIVERABLES[dept]!.title} for the goal: ${goal}`,
      agentSlug: `${dept}-default`,
      dependsOn: dependsOn.filter((d) => available.has(`${d}-default`)),
      acceptanceCriteria: [`A written ${DELIVERABLES[dept]!.title.toLowerCase()} saved in the workspace`],
      review,
      estimatedCostCents: 30,
      estimatedMinutes: 5
    });
    const nodes = [
      step("design", []),
      step("engineering", ["design"], true),
      step("marketing", ["design"], true),
      step("sales", ["marketing"]),
      step("support", ["engineering"]),
      step("operations", []),
      step("finance", ["operations"]),
      step("legal", [])
    ].filter((node) => available.has(node.agentSlug));
    return {
      toolCalls: [
        {
          name: "propose_plan",
          input: { summary: `${DEMO_MARK} Every department prepares its part of the launch; design leads, engineering and marketing build on it.`, nodes }
        }
      ]
    };
  }

  // The Reviewer: read-only tools plus finish_run.
  if (has("finish_run") && !has("write_file")) {
    return { toolCalls: [{ name: "finish_run", input: { status: "done", summary: "The work meets its acceptance criteria.", findings: [] } }] };
  }

  // A department agent with workspace tools. Each department follows a short script of real tool calls. Marketing
  // consults Design first (ask_agent); Sales hands part of its work to Support (delegate_agent) and drafts an email to
  // a prospect, which waits for the founder's approval like any outside action. Delegated work writes its own note
  // and hands back with finish_run.
  if (has("write_file")) {
    const dept = departmentOf(req.system) ?? "operations";
    const deliverable = DELIVERABLES[dept] ?? DELIVERABLES.operations!;
    const delegated = /\nDelegated by: /.test(req.request);
    const write = (path: string, content: string, title: string): ScriptedAnswer => ({
      text: `Working on the ${title.toLowerCase()}.`,
      toolCalls: [{ name: "write_file", input: { path, content, summary: `${title} (demo)` } }]
    });
    const finish = (path: string, title: string, findings: string[] = []): ScriptedAnswer =>
      has("finish_run")
        ? {
            toolCalls: [
              {
                name: "finish_run",
                input: {
                  status: "done",
                  summary: `${title} written to ${path}.`,
                  artifacts: [{ type: "file", ref: path, title }],
                  findings,
                  nextSteps: ["Review the draft and request changes where needed."]
                }
              }
            ]
          }
        : { text: `${title} is ready at \`${path}\`. ${DEMO_MARK}` };

    let script: ScriptedAnswer[];
    if (delegated) {
      const path = `${dept}/objection-answers.md`;
      const body = `# Objection answers\n\n${DEMO_MARK}\n\n${req.request.slice(0, 500)}\n\n## Answers\n- **Price:** one hour saved a week pays for the Team plan.\n- **Data access:** read-only connections, revocable at any time.\n- **Setup time:** the first brief arrives the same day.`;
      script = [write(path, body, "Objection answers"), finish(path, "Objection answers")];
    } else {
      const own = write(deliverable.path, deliverable.body(req.request.slice(0, 400)), deliverable.title);
      const done = finish(deliverable.path, deliverable.title, dept === "sales" ? ["Ops leads reply most often to short emails sent on Tuesday mornings."] : []);
      // Design states the brand kit in its final answer, where the engine picks it up as the company's Brand Kit.json.
      if (dept === "design") done.text = `Brand kit:\n\n\`\`\`json\n${JSON.stringify({ companyName: "The company", colors: { primary: "#1F4E79", accent: "#E8A33D" }, typography: { heading: "Source Serif", body: "Inter" } })}\n\`\`\``;
      const email: ScriptedAnswer = {
        text: "Drafting the first outreach email. It goes out only after the founder approves it.",
        toolCalls: [
          {
            name: "email_send",
            input: { to: "ops-lead@prospect.example", subject: "Your weekly numbers, without the dashboard", body: `Hi,\n\nWould a two-minute demo help?\n\n${DEMO_MARK}` }
          }
        ]
      };
      const wantsEmail = has("email_send") && (dept === "sales" || /\bemail\b/i.test(req.request));
      if (dept === "marketing" && has("ask_agent")) {
        script = [
          { text: "Checking the brand direction with Design first.", toolCalls: [{ name: "ask_agent", input: { agentSlug: "design-default", question: "Which colours and tone should the launch plan use?" } }] },
          own,
          done
        ];
      } else if (dept === "sales" && has("delegate_agent") && req.request.length > 0 && !/\bemail\b/i.test(req.request.split("\n")[0] ?? "")) {
        script = [
          {
            text: "Support hears the objections first-hand; handing that part over.",
            toolCalls: [
              {
                name: "delegate_agent",
                input: { agentSlug: "support-default", objective: "Write short answers to the three objections prospects raise most", acceptanceCriteria: ["Three objections, one answer each"] }
              }
            ]
          },
          own,
          ...(wantsEmail ? [email] : []),
          done
        ];
      } else {
        script = [...(wantsEmail ? [email] : []), own, done];
      }
    }
    return script[req.turn] ?? { text: `${deliverable.title} is ready. ${DEMO_MARK}` };
  }

  // A teammate's read-only question (ask_agent).
  if (/^Question from /.test(req.request)) {
    return { text: `${DEMO_MARK}\n\nUse the calm, precise tone of the brand direction: primary #1F4E79, accent #E8A33D, Inter for the interface.` };
  }

  // Read-only work: plan reports, briefings, consults.
  return { text: `${DEMO_MARK}\n\nSummary: the team finished its steps; every deliverable is in the workspace for review.` };
};

// ── Wire format ───────────────────────────────────────────────────────────────

function sse(type: string, data: unknown): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

let toolSeq = 0;

export function answerToSse(model: string, answer: ScriptedAnswer): string {
  const blocks: string[] = [];
  const inputTokens = answer.inputTokens ?? 1200;
  const outputTokens = answer.outputTokens ?? 300;
  blocks.push(
    sse("message_start", {
      type: "message_start",
      message: {
        id: `msg_demo_${Date.now().toString(36)}`,
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: inputTokens, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
      }
    })
  );
  let index = 0;
  if (answer.text) {
    blocks.push(sse("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }));
    for (const piece of answer.text.match(/[\s\S]{1,40}/g) ?? []) {
      blocks.push(sse("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: piece } }));
    }
    blocks.push(sse("content_block_stop", { type: "content_block_stop", index }));
    index += 1;
  }
  for (const call of answer.toolCalls ?? []) {
    toolSeq += 1;
    blocks.push(
      sse("content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: `toolu_demo_${toolSeq}`, name: call.name, input: {} } })
    );
    blocks.push(sse("content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(call.input) } }));
    blocks.push(sse("content_block_stop", { type: "content_block_stop", index }));
    index += 1;
  }
  blocks.push(
    sse("message_delta", {
      type: "message_delta",
      delta: { stop_reason: answer.toolCalls?.length ? "tool_use" : "end_turn", stop_sequence: null },
      usage: { output_tokens: outputTokens }
    })
  );
  blocks.push(sse("message_stop", { type: "message_stop" }));
  return blocks.join("");
}

export function parseModelRequest(body: Record<string, unknown>): ModelRequest {
  const system = Array.isArray(body.system) ? textOf(body.system) : typeof body.system === "string" ? body.system : "";
  const messages = (Array.isArray(body.messages) ? body.messages : []) as Array<{ role: string; content: unknown }>;
  const tools = (Array.isArray(body.tools) ? body.tools : []).map((tool) => String((tool as { name?: unknown }).name ?? ""));
  const firstUser = messages.find((m) => m.role === "user");
  const last = messages.at(-1);
  const lastResults =
    last?.role === "user" && Array.isArray(last.content)
      ? (last.content as Array<{ type?: string; tool_use_id?: string; content?: unknown }>)
          .filter((b) => b.type === "tool_result")
          .map((b) => ({ toolUseId: b.tool_use_id ?? "", content: textOf(b.content) }))
      : [];
  return {
    model: String(body.model ?? "claude-demo"),
    system,
    tools,
    messages,
    turn: messages.filter((m) => m.role === "assistant").length,
    request: textOf(firstUser?.content ?? ""),
    lastResults
  };
}

/** A fetch implementation that answers Messages API calls with the brain's scripted, streamed answers. */
export function scriptedTransport(brain: Brain = defaultBrain, onRequest?: (request: ModelRequest) => void) {
  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!/\/v1\/messages(\?|$)/.test(url)) {
      return new Response(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "scripted transport only serves /v1/messages" } }), {
        status: 404,
        headers: { "content-type": "application/json" }
      });
    }
    const raw = init?.body ?? (input instanceof Request ? await input.text() : "{}");
    const body = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw as ArrayBuffer)) as Record<string, unknown>;
    const request = parseModelRequest(body);
    onRequest?.(request);
    const answer = brain(request);
    if (body.stream === false || body.stream === undefined) {
      // Non-streaming call: return the assembled message.
      const content = [
        ...(answer.text ? [{ type: "text", text: answer.text }] : []),
        ...(answer.toolCalls ?? []).map((call, i) => ({ type: "tool_use", id: `toolu_demo_ns_${Date.now()}_${i}`, name: call.name, input: call.input }))
      ];
      return new Response(
        JSON.stringify({
          id: `msg_demo_${Date.now().toString(36)}`,
          type: "message",
          role: "assistant",
          model: request.model,
          content,
          stop_reason: answer.toolCalls?.length ? "tool_use" : "end_turn",
          stop_sequence: null,
          usage: { input_tokens: answer.inputTokens ?? 1200, output_tokens: answer.outputTokens ?? 300 }
        }),
        { status: 200, headers: { "content-type": "application/json", "request-id": "req_demo" } }
      );
    }
    return new Response(answerToSse(request.model, answer), {
      status: 200,
      headers: { "content-type": "text/event-stream", "request-id": "req_demo" }
    });
  };
}
