"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { destroySession, requestMagicLink, SESSION_COOKIE } from "@/lib/auth";
import { isUserError } from "@/lib/errors";
import { clearSessionCookie, requestMeta } from "../session";
import type { FormState } from "./state";

export async function requestMagicLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const { ip } = await requestMeta();
    const r = await requestMagicLink(String(formData.get("email") ?? ""), ip, String(formData.get("next") ?? "/verify"));
    return { ok: true, message: "Check your email for a sign-in link. It expires in 15 minutes.", devLink: r.devLink };
  } catch (e) {
    return { error: isUserError(e) ? e.message : "Something went wrong. Try again." };
  }
}

export async function logoutAction() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await destroySession(token);
  await clearSessionCookie();
  redirect("/");
}
