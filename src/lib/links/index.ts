/**
 * Paths into the web app, in one place, for links the backend puts in notifications, emails, knowledge hits and
 * webhooks. They must match the routes in src/app/c/[companyId] (see docs/UX_STRATEGY.md).
 */
const base = (companyId: string) => `/c/${encodeURIComponent(companyId)}`;

export const links = {
  company: (companyId: string) => base(companyId),
  setup: (companyId: string) => `/start?company=${encodeURIComponent(companyId)}`,
  work: (companyId: string) => `${base(companyId)}/work`,
  run: (companyId: string, runId: string) => `${base(companyId)}/work/${encodeURIComponent(runId)}`,
  session: (companyId: string, sessionId: string) => `${base(companyId)}/work?session=${encodeURIComponent(sessionId)}`,
  task: (companyId: string, taskId: string) => `${base(companyId)}/work?task=${encodeURIComponent(taskId)}`,
  plan: (companyId: string, planId: string) => `${base(companyId)}/plans/${encodeURIComponent(planId)}`,
  inbox: (companyId: string) => `${base(companyId)}/inbox`,
  outputs: (companyId: string) => `${base(companyId)}/work?tab=outputs`,
  output: (companyId: string, artifactId: string) => `${base(companyId)}/outputs/${encodeURIComponent(artifactId)}`,
  file: (companyId: string, fileId: string) => `${base(companyId)}/work?tab=outputs&file=${encodeURIComponent(fileId)}`,
  /** Home with the Cofounder panel open (on a given conversation). */
  cofounder: (companyId: string, threadId?: string) => `${base(companyId)}?chat=${threadId ? encodeURIComponent(threadId) : "1"}`,
  settings: (companyId: string, section?: string) => `${base(companyId)}/settings${section ? `/${section}` : ""}`
};
