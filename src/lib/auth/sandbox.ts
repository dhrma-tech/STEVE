import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db/client";
import { getAuthSecret } from "@/lib/auth/secret";
import { ConflictError } from "@/lib/utils/error";

/**
 * Guest sign-in. An email typed into a form proves nothing, so it is never enough to enter an existing account:
 *
 *  - an account that signs in with GitHub is never reachable through guest sign-in;
 *  - an existing guest account is resumed only from a browser that holds that guest's device token (an httpOnly,
 *    signed cookie set when the guest signed in there), or in development, where the app serves one local founder;
 *  - otherwise the email is refused (409) and the person picks another one.
 */

export const guestDeviceCookieName = "steve_guest";
const DEVICE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

function sign(userId: string): string {
  const encoded = Buffer.from(userId, "utf8").toString("base64url");
  return `${encoded}.${createHmac("sha256", getAuthSecret()).update(`guest:${encoded}`).digest("base64url")}`;
}

/** The guest user id a device token names, or null when it is missing or forged. */
export function verifyGuestDeviceToken(value: string | undefined | null): string | null {
  if (!value) return null;
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature) return null;
  const expected = createHmac("sha256", getAuthSecret()).update(`guest:${encoded}`).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return Buffer.from(encoded, "base64url").toString("utf8") || null;
}

async function deviceGuestId(): Promise<string | null> {
  const store = await cookies();
  return verifyGuestDeviceToken(store.get(guestDeviceCookieName)?.value);
}

export async function setGuestDeviceCookie(userId: string) {
  const store = await cookies();
  store.set(guestDeviceCookieName, sign(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DEVICE_MAX_AGE_SECONDS
  });
}

export async function findOrCreateSandboxUser({ displayName, email }: { displayName: string; email: string }) {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = displayName.trim() || "Founder";

  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    if (!existing.isSandbox || existing.deletedAt) {
      throw new ConflictError("This email belongs to an account that signs in with GitHub. Use GitHub, or another email for a guest workspace.");
    }
    const resumable = process.env.NODE_ENV !== "production" || (await deviceGuestId()) === existing.id;
    if (!resumable) {
      throw new ConflictError("This email is already used by a guest workspace on another device. Sign in from that device, or use another email.");
    }
  }

  const user = existing
    ? await prisma.user.update({ where: { id: existing.id }, data: { preferredName: trimmedName, name: trimmedName } })
    : await prisma.user.create({
        data: { email: normalizedEmail, preferredName: trimmedName, name: trimmedName, onboardingStatus: "not_started", isSandbox: true }
      });

  await prisma.userPreference.upsert({
    where: { userId: user.id },
    update: { preferredName: trimmedName },
    create: { userId: user.id, preferredName: trimmedName, timezone: "UTC" }
  });
  await setGuestDeviceCookie(user.id);
  return user;
}
