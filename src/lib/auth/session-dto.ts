import { getSession } from "@/lib/auth/session";
import { isGitHubOAuthConfigured, isSandboxLoginEnabled } from "@/lib/auth/policy";
import type { Session } from "@/contracts/domain";
import type { Role } from "@/contracts/common";

/** The signed-in user, their companies and which sign-in methods are offered, in the contract shape. */
export async function sessionDto(): Promise<Session> {
  const session = await getSession();
  return {
    user: session.user
      ? { id: session.user.id, email: session.user.email, name: session.user.preferredName, avatarUrl: session.user.avatarUrl, isGuest: session.user.isSandbox }
      : null,
    companies: session.organizations.map((org) => ({
      id: org.id,
      name: org.name,
      slug: org.slug,
      role: org.role as Role,
      status: org.status === "active" ? ("active" as const) : ("onboarding" as const)
    })),
    activeCompanyId: session.activeOrgId,
    guestSignInEnabled: isSandboxLoginEnabled(),
    githubSignInEnabled: isGitHubOAuthConfigured()
  };
}
