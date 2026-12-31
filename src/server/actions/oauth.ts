"use server";
import { redirect } from "next/navigation";
import { config } from "@/lib/config";
import { isUserError } from "@/lib/errors";
import { isProvider, mockProfile, providerMode, signInWithProfile } from "@/lib/oauth";
import { setSessionCookie } from "../session";

/** Test-mode stand-in for Google / Facebook / X. Only works while MOCK_PROVIDERS=true and that provider has no keys. */
export async function mockOAuthAction(fd: FormData) {
  const provider = String(fd.get("provider") ?? "");
  const nextRaw = String(fd.get("next") ?? "/verify");
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/verify";
  if (!config.mockProviders || !isProvider(provider) || providerMode(provider) !== "mock") redirect("/login");
  let dest = next;
  try {
    const { sessionToken, needsEmail } = await signInWithProfile(provider, mockProfile(provider, String(fd.get("email") ?? ""), fd.get("shareEmail") === "on"));
    await setSessionCookie(sessionToken);
    if (needsEmail) dest = "/verify";
  } catch (e) {
    dest = `/auth/mock?provider=${provider}&error=${encodeURIComponent(isUserError(e) ? e.message : "Sign-in failed.")}`;
  }
  redirect(dest);
}
