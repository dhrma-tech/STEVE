import Link from "next/link";
import { cookies } from "next/headers";
import { CHARTERS } from "@/server/departments/charters";
import { DepartmentGlyph } from "@/features/department-glyph";
import { Orbit } from "@/features/orbit";

export const metadata = { title: "STEVE — run the company, keep the gate" };

const STEPS = [
  { n: "1", title: "Hand off an outcome", body: "Say what you want in a sentence. The Chief of Staff turns it into a plan across departments, with owners, order and cost, and waits for your yes." },
  { n: "2", title: "The team does the work", body: "Department agents use real tools: they write files, open pull requests, draft outreach, set up billing. Every step is in a trace you can read." },
  { n: "3", title: "You keep the gate", body: "Anything that sends, spends, publishes, deploys or deletes stops and asks you first. You review every output before it counts as done." }
];

export default async function Landing() {
  const signedIn = !!(await cookies()).get("steve_session")?.value;
  const departments = Object.values(CHARTERS);
  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
        <span className="font-display text-[1.35rem] tracking-tight text-ink">STEVE</span>
        <Link href={signedIn ? "/sign-in?continue=1" : "/sign-in"} className="inline-flex h-9 items-center rounded-control border border-field/60 bg-surface px-3.5 text-small font-medium text-ink hover:bg-surface-2">
          {signedIn ? "Open workspace" : "Sign in"}
        </Link>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-8 md:grid-cols-[1.1fr_1fr] md:pt-20">
          <div className="enter">
            <p className="mb-5 text-micro uppercase tracking-[0.12em] text-ink-3">An operating system for a startup</p>
            <h1 className="font-display text-[2.6rem] leading-[1.04] tracking-[-0.01em] text-ink sm:text-display-xl">
              Eight departments do the work.
              <br />
              <em className="text-accent-strong">You keep the gate.</em>
            </h1>
            <p className="mt-6 max-w-lg text-[1.0625rem] leading-relaxed text-ink-2">
              STEVE runs engineering, marketing, sales, design, support, operations, finance and legal as AI agents that plan,
              build and hand work to each other, and stops to ask you before anything reaches the outside world.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href={signedIn ? "/sign-in?continue=1" : "/sign-in"} className="inline-flex h-11 items-center rounded-control bg-accent px-5 text-body font-medium text-accent-ink hover:brightness-[1.06]">
                {signedIn ? "Open your workspace" : "Start a company"}
              </Link>
              <a href="#how" className="inline-flex h-11 items-center px-2 text-body text-ink-2 underline-offset-4 hover:text-ink hover:underline">
                How it works
              </a>
            </div>
          </div>
          <div className="enter mx-auto w-full max-w-[460px] rounded-[14px] border border-line bg-surface p-4 shadow-float [animation-delay:80ms]">
            <Orbit
              centerLabel="STEVE"
              stations={departments.map((d) => ({ slug: d.slug, name: d.name, activeRuns: 0, waitingRuns: 0, href: "#departments" }))}
            />
            <p className="px-2 pb-1 text-center text-small text-ink-3">One system, eight departments. When an agent works, its marker appears on the ring.</p>
          </div>
        </section>

        <section id="how" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-8 md:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.n}>
                <p className="font-mono text-small text-accent-strong">{step.n}</p>
                <h2 className="mt-2 font-display text-display-m text-ink">{step.title}</h2>
                <p className="mt-3 text-body text-ink-2">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="departments" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="font-display text-display-l text-ink">The team</h2>
            <p className="mt-2 max-w-xl text-body text-ink-2">Each department has a charter: what it is for, what it delivers and how it works with the others.</p>
            <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {departments.map((department) => (
                <li key={department.slug}>
                  <div className="flex items-center gap-2 text-ink">
                    <DepartmentGlyph slug={department.slug} />
                    <h3 className="text-body font-semibold">{department.name}</h3>
                  </div>
                  <p className="mt-2 text-small text-ink-2">{department.mission}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-8 md:grid-cols-[1fr_1.4fr]">
            <h2 className="font-display text-display-l text-ink">Leverage without losing control</h2>
            <dl className="grid gap-6 sm:grid-cols-2">
              {[
                ["Approvals by risk", "Reading and drafting run on their own. Sending, spending, publishing, deploying and deleting always ask."],
                ["Budgets that hold", "A cap per run, per day, per department and per agent. Work stops at the limit and says so."],
                ["A trace for everything", "Every model turn, tool call, handoff, cost and approval is recorded and can be replayed."],
                ["One switch to stop", "Pause every agent at once. Running work stops at its next step."]
              ].map(([title, body]) => (
                <div key={title}>
                  <dt className="text-body font-semibold text-ink">{title}</dt>
                  <dd className="mt-1 text-small text-ink-2">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-small text-ink-3 sm:px-8">
          <span className="font-display text-body text-ink-2">STEVE</span>
          <span>Agents propose. You decide.</span>
        </div>
      </footer>
    </div>
  );
}
