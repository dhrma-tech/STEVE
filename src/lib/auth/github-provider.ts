import { prisma } from "@/lib/db/client";

export const githubStateCookieName = "steve_github_state";

export type GitHubProfile = {
  githubId: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
};

/**
 * The STEVE user for a GitHub identity. Matched by GitHub id first; by verified email only when that email belongs
 * to another GitHub-backed account. A guest account is never merged into a GitHub identity by email: anyone can
 * type an email into guest sign-in, so merging would hand the real account to whoever made the guest first. The
 * guest keeps its workspace and gives up the email address.
 */
export async function findOrCreateGitHubUser(profile: GitHubProfile) {
  const normalizedEmail = profile.email?.trim().toLowerCase() ?? null;
  const displayName = profile.displayName.trim() || "Founder";

  let existing = await prisma.user.findUnique({ where: { githubId: profile.githubId } });
  if (!existing && normalizedEmail) {
    const byEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (byEmail && !byEmail.isSandbox && !byEmail.githubId) existing = byEmail;
    else if (byEmail && byEmail.isSandbox) await prisma.user.update({ where: { id: byEmail.id }, data: { email: null } });
  }
  // A GitHub account whose email now belongs to another STEVE user keeps its own email.
  const emailTaken = normalizedEmail
    ? await prisma.user.findFirst({ where: { email: normalizedEmail, ...(existing ? { id: { not: existing.id } } : {}) }, select: { id: true } })
    : null;
  const email = emailTaken ? (existing?.email ?? null) : (normalizedEmail ?? existing?.email ?? null);

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { githubId: profile.githubId, email, name: displayName, preferredName: existing.preferredName ?? displayName, avatarUrl: profile.avatarUrl, isSandbox: false }
      })
    : await prisma.user.create({
        data: { githubId: profile.githubId, email, name: displayName, preferredName: displayName, avatarUrl: profile.avatarUrl, onboardingStatus: "not_started", isSandbox: false }
      });

  await prisma.userPreference.upsert({
    where: { userId: user.id },
    update: { preferredName: user.preferredName ?? displayName },
    create: { userId: user.id, preferredName: user.preferredName ?? displayName, timezone: "UTC" }
  });

  return user;
}
