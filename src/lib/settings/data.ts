import { requireOrgAdmin, requireOrgMember } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";

/**
 * Account and company settings not yet typed in `src/contracts`: personal preferences, organization details with
 * context imports, and notification preferences. The legacy UI's settings for AI model ids, env files, agent inboxes,
 * the support widget and "advanced" repo/database switching were removed with it: they stored fabricated states
 * (DNS records, sandbox projects, pushed env files) that nothing behind them provided.
 */

const userPreferenceDefaults = { theme: "system", shadowsEnabled: true };

export type PreferencesSettingsData = Awaited<ReturnType<typeof getPreferencesSettings>>;
export type OrganizationSettingsData = Awaited<ReturnType<typeof getOrganizationSettings>>;
export type NotificationSettingsData = Awaited<ReturnType<typeof getNotificationSettings>>;

export async function getPreferencesSettings(orgId: string) {
  const { user, membership, organization } = await requireOrgMember(orgId);
  const [preferences, profile] = await Promise.all([ensureUserPreference(user.id), prisma.user.findUnique({ where: { id: user.id } })]);
  const timezone = profile?.timezone ?? preferences.timezone ?? "UTC";

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.preferredName ?? profile?.name ?? "Founder",
      preferredName: user.preferredName ?? preferences.preferredName ?? "",
      avatarUrl: user.avatarUrl,
      timezone,
      isSandbox: user.isSandbox
    },
    organization: {
      id: organization.id,
      name: organization.name,
      role: membership.role
    },
    preferences: {
      theme: preferences.theme,
      shadowsEnabled: preferences.shadowsEnabled,
      timezone,
      preferredName: preferences.preferredName ?? user.preferredName ?? ""
    }
  };
}

export async function updatePreferencesSettings({
  orgId,
  preferredName,
  timezone,
  theme,
  shadowsEnabled
}: {
  orgId: string;
  preferredName?: string | null;
  timezone?: string | null;
  theme?: string | null;
  shadowsEnabled?: boolean | null;
}) {
  const { user } = await requireOrgMember(orgId);
  const nextPreferredName = preferredName !== undefined ? preferredName?.trim().slice(0, 80) || null : undefined;
  const nextTimezone = timezone !== undefined ? timezone?.trim().slice(0, 80) || null : undefined;
  const nextTheme = theme && ["light", "system", "dark"].includes(theme) ? theme : undefined;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        ...(nextPreferredName !== undefined ? { preferredName: nextPreferredName } : {}),
        ...(nextTimezone !== undefined ? { timezone: nextTimezone } : {})
      }
    }),
    prisma.userPreference.upsert({
      where: { userId: user.id },
      update: {
        ...(nextPreferredName !== undefined ? { preferredName: nextPreferredName } : {}),
        ...(nextTimezone !== undefined ? { timezone: nextTimezone } : {}),
        ...(nextTheme ? { theme: nextTheme } : {}),
        ...(shadowsEnabled !== undefined && shadowsEnabled !== null ? { shadowsEnabled } : {})
      },
      create: {
        userId: user.id,
        preferredName: nextPreferredName,
        timezone: nextTimezone,
        theme: nextTheme ?? userPreferenceDefaults.theme,
        shadowsEnabled: shadowsEnabled ?? userPreferenceDefaults.shadowsEnabled
      }
    })
  ]);

  return getPreferencesSettings(orgId);
}

export async function getOrganizationSettings(orgId: string) {
  await requireOrgAdmin(orgId);
  const [organization, memberships, imports] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: orgId } }),
    prisma.membership.findMany({
      where: { organizationId: orgId },
      include: { user: true },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }]
    }),
    prisma.onboardingAnswer.findMany({
      where: { organizationId: orgId, questionKey: { startsWith: "context_import_" } },
      orderBy: { updatedAt: "desc" }
    })
  ]);

  return {
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      description: organization.description,
      stage: organization.stage,
      status: organization.status
    },
    members: memberships.map((membership) => ({
      id: membership.id,
      role: membership.role,
      acceptedAt: membership.acceptedAt?.toISOString() ?? null,
      user: {
        id: membership.user.id,
        name: membership.user.preferredName ?? membership.user.name ?? membership.user.email ?? "Member",
        email: membership.user.email,
        avatarUrl: membership.user.avatarUrl
      }
    })),
    contextImports: imports.map((item) => ({
      id: item.id,
      source: item.questionKey.replace("context_import_", ""),
      content: item.freeText ?? "",
      updatedAt: item.updatedAt.toISOString()
    }))
  };
}

export async function updateOrganizationSettings({
  orgId,
  name,
  description
}: {
  orgId: string;
  name?: string | null;
  description?: string | null;
}) {
  const { user } = await requireOrgAdmin(orgId);
  await prisma.organization.update({
    where: { id: orgId },
    data: {
      ...(name !== undefined ? { name: name?.trim().slice(0, 80) || "Untitled company" } : {}),
      ...(description !== undefined ? { description: description?.trim().slice(0, 2000) || null } : {})
    }
  });
  await prisma.auditLog.create({
    data: {
      organizationId: orgId,
      actorUserId: user.id,
      action: "settings.organization.updated",
      targetType: "organization",
      targetId: orgId
    }
  });
  return getOrganizationSettings(orgId);
}

export async function importOrganizationContext({
  orgId,
  source,
  content
}: {
  orgId: string;
  source: string;
  content: string;
}) {
  const { user } = await requireOrgAdmin(orgId);
  const normalizedSource = normalizeSource(source);
  const key = `context_import_${normalizedSource}`;
  await prisma.onboardingAnswer.upsert({
    where: { organizationId_questionKey: { organizationId: orgId, questionKey: key } },
    update: {
      freeText: content.slice(0, 12_000),
      answeredByUserId: user.id,
      aiDecided: false
    },
    create: {
      organizationId: orgId,
      questionKey: key,
      questionText: `Context import from ${source}`,
      freeText: content.slice(0, 12_000),
      answeredByUserId: user.id
    }
  });
  return getOrganizationSettings(orgId);
}

export async function getNotificationSettings(orgId: string) {
  const { user } = await requireOrgMember(orgId);
  const preferences = await ensureNotificationPreference(user.id, orgId);
  return {
    desktopAlerts: preferences.desktopAlerts,
    emailTaskUpdates: preferences.emailTaskUpdates,
    emailBilling: preferences.emailBilling,
    inAppMentions: preferences.inAppMentions,
    emailApprovals: preferences.emailApprovals,
    emailBriefings: preferences.emailBriefings
  };
}

export async function updateNotificationSettings({
  orgId,
  desktopAlerts,
  emailTaskUpdates,
  emailBilling,
  inAppMentions,
  emailApprovals,
  emailBriefings
}: {
  orgId: string;
  desktopAlerts?: boolean | null;
  emailTaskUpdates?: boolean | null;
  emailBilling?: boolean | null;
  inAppMentions?: boolean | null;
  emailApprovals?: boolean | null;
  emailBriefings?: boolean | null;
}) {
  const { user } = await requireOrgMember(orgId);
  await prisma.notificationPreference.upsert({
    where: { userId_organizationId: { userId: user.id, organizationId: orgId } },
    update: {
      ...(desktopAlerts !== undefined && desktopAlerts !== null ? { desktopAlerts } : {}),
      ...(emailTaskUpdates !== undefined && emailTaskUpdates !== null ? { emailTaskUpdates } : {}),
      ...(emailBilling !== undefined && emailBilling !== null ? { emailBilling } : {}),
      ...(inAppMentions !== undefined && inAppMentions !== null ? { inAppMentions } : {}),
      ...(emailApprovals !== undefined && emailApprovals !== null ? { emailApprovals } : {}),
      ...(emailBriefings !== undefined && emailBriefings !== null ? { emailBriefings } : {})
    },
    create: {
      userId: user.id,
      organizationId: orgId,
      desktopAlerts: desktopAlerts ?? false,
      emailTaskUpdates: emailTaskUpdates ?? true,
      emailBilling: emailBilling ?? true,
      inAppMentions: inAppMentions ?? true,
      emailApprovals: emailApprovals ?? true,
      emailBriefings: emailBriefings ?? true
    }
  });
  return getNotificationSettings(orgId);
}

async function ensureUserPreference(userId: string) {
  return prisma.userPreference.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      ...userPreferenceDefaults
    }
  });
}

async function ensureNotificationPreference(userId: string, orgId: string) {
  return prisma.notificationPreference.upsert({
    where: { userId_organizationId: { userId, organizationId: orgId } },
    update: {},
    create: {
      userId,
      organizationId: orgId,
      desktopAlerts: false,
      emailTaskUpdates: true,
      emailBilling: true,
      inAppMentions: true
    }
  });
}

function normalizeSource(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "other";
}
