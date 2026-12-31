"use server";
import { redirect } from "next/navigation";
import { requestMagicLink } from "@/lib/auth";
import { config } from "@/lib/config";
import { isUserError } from "@/lib/errors";
import { completeVerificationPayment, MOCK_DUPLICATE_CARD, startVerificationPayment } from "@/lib/payment";
import { randomToken } from "@/lib/crypto";
import { saveOnboarding } from "@/lib/verification";
import { requestMeta, requireUser } from "../session";
import type { FormState } from "./state";

function fail(e: unknown): FormState {
  if (!isUserError(e)) console.error(e);
  return { error: isUserError(e) ? e.message : "Something went wrong. Try again." };
}

/** For accounts whose provider gave no email (some X accounts): send a confirm link to the signed-in user. */
export async function confirmEmailAction(_p: FormState, fd: FormData): Promise<FormState> {
  await requireUser("/verify");
  try {
    const { ip } = await requestMeta();
    const r = await requestMagicLink(String(fd.get("email") ?? ""), ip, "/verify");
    return { ok: true, message: "Check your email for a confirmation link.", devLink: r.devLink };
  } catch (e) {
    return fail(e);
  }
}

export async function saveOnboardingAction(_p: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser("/verify");
  try {
    await saveOnboarding(u.id, {
      city: String(fd.get("city") ?? ""),
      state: String(fd.get("state") ?? ""),
      budgetBand: String(fd.get("budgetBand") ?? ""),
      role: String(fd.get("role") ?? ""),
      attest: fd.get("attest") === "on",
    });
  } catch (e) {
    return fail(e);
  }
  redirect("/verify?result=ready");
}

export async function startPaymentAction(_p: FormState, _fd: FormData): Promise<FormState> {
  const u = await requireUser("/verify");
  let url: string;
  try {
    url = await startVerificationPayment(u.id);
  } catch (e) {
    return fail(e);
  }
  redirect(url);
}

/** Test-mode checkout: pays with a new card, with a card another account already used, or declines. */
export async function mockPayAction(fd: FormData) {
  if (!config.mockProviders || config.stripeEnabled) redirect("/verify");
  await requireUser("/verify");
  const outcome = String(fd.get("outcome"));
  const card = outcome === "duplicate" ? MOCK_DUPLICATE_CARD : outcome === "pay" ? `mock-card-${randomToken(10)}` : null;
  let result = "failed";
  try {
    result = (await completeVerificationPayment(String(fd.get("session") ?? ""), { paid: !!card, cardFingerprint: card })).outcome;
  } catch {
    result = "failed";
  }
  redirect(`/verify?result=${result}`);
}
