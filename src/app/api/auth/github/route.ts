import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { githubStateCookieName } from "@/lib/auth/github-provider";
import { clientIp, rateLimitResponse } from "@/lib/security/rate-limit";

/**
 * Start GitHub sign-in. Without a GitHub OAuth app on this server it signs nobody in: it sends the person back to
 * the sign-in page, which offers guest sign-in when that is enabled.
 */
export async function GET(request: Request) {
  const limited = await rateLimitResponse("auth", `ip:${clientIp(request)}`);
  if (limited) return limited;
  const url = new URL(request.url);
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId || !process.env.GITHUB_CLIENT_SECRET) {
    return NextResponse.redirect(new URL("/sign-in?error=github_not_configured", url.origin));
  }

  const redirectUri = new URL("/api/auth/github/callback", url.origin);
  const githubUrl = new URL("https://github.com/login/oauth/authorize");
  const state = randomBytes(18).toString("base64url");
  githubUrl.searchParams.set("client_id", clientId);
  githubUrl.searchParams.set("redirect_uri", redirectUri.toString());
  githubUrl.searchParams.set("scope", "read:user user:email");
  githubUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(githubUrl);
  response.cookies.set(githubStateCookieName, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10
  });
  return response;
}
