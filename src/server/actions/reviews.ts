"use server";
import { redirect } from "next/navigation";
import { isUserError } from "@/lib/errors";
import { REASON_LABELS } from "@/lib/providers/moderation";
import { appealReview, editReview, retractReview, submitReview } from "@/lib/reviews";
import { devScreenerOverride, requestMeta, requireReviewer } from "../session";
import type { FormState } from "./state";

function readFields(fd: FormData) {
  return {
    visitType: String(fd.get("visitType") ?? ""),
    priceOpinionUsd: String(fd.get("priceOpinionUsd") ?? "") as unknown as number,
    askingPriceUsd: (String(fd.get("askingPriceUsd") ?? "") || null) as unknown as number | null,
    tags: fd.getAll("tags").map(String),
    commentary: String(fd.get("commentary") ?? ""),
    conflictAttested: fd.get("conflict") === "on",
  };
}

function explain(e: unknown): FormState {
  if (!isUserError(e)) {
    console.error(e);
    return { error: "Something went wrong. Try again." };
  }
  const fe = { ...(e.fieldErrors ?? {}) };
  if (fe.commentary && /^[a-z_,]+$/.test(fe.commentary)) {
    fe.commentary = fe.commentary
      .split(",")
      .map((c) => REASON_LABELS[c] ?? c)
      .join(" · ");
  }
  return { error: e.message, fieldErrors: fe };
}

export async function submitReviewAction(_p: FormState, fd: FormData): Promise<FormState> {
  const u = await requireReviewer();
  const meta = await requestMeta();
  let path: string;
  let status: string;
  try {
    const r = await submitReview(
      { userId: u.id, reviewerId: u.reviewerId, ip: meta.ip, userAgent: meta.userAgent, devScreenerOverride: await devScreenerOverride() },
      {
        listingUrl: String(fd.get("listingUrl") ?? ""),
        street: String(fd.get("street") ?? ""),
        unit: String(fd.get("unit") ?? "") || null,
        city: String(fd.get("city") ?? ""),
        state: String(fd.get("state") ?? ""),
        postalCode: String(fd.get("postalCode") ?? ""),
        competitorAttested: fd.get("competitor") === "on",
        ...readFields(fd),
      },
    );
    path = r.propertyPath;
    status = r.status;
  } catch (e) {
    return explain(e);
  }
  redirect(`/account?submitted=${status}&property=${encodeURIComponent(path)}`);
}

export async function editReviewAction(_p: FormState, fd: FormData): Promise<FormState> {
  const u = await requireReviewer();
  const meta = await requestMeta();
  try {
    await editReview({ userId: u.id, reviewerId: u.reviewerId, ip: meta.ip, userAgent: meta.userAgent, devScreenerOverride: await devScreenerOverride() }, String(fd.get("reviewId")), readFields(fd));
  } catch (e) {
    return explain(e);
  }
  redirect(`/account?notice=${encodeURIComponent("Your edit was saved and is waiting for moderation.")}`);
}

export async function retractReviewAction(fd: FormData) {
  const u = await requireReviewer();
  let msg = "Review retracted.";
  try {
    await retractReview({ reviewerId: u.reviewerId }, String(fd.get("reviewId")));
  } catch (e) {
    msg = isUserError(e) ? e.message : "Something went wrong.";
  }
  redirect(`/account?notice=${encodeURIComponent(msg)}`);
}

export async function appealReviewAction(fd: FormData) {
  const u = await requireReviewer();
  let msg = "Appeal submitted. A moderator will look at it.";
  try {
    await appealReview({ reviewerId: u.reviewerId }, String(fd.get("reviewId")), String(fd.get("body") ?? ""));
  } catch (e) {
    msg = isUserError(e) ? e.message : "Something went wrong.";
  }
  redirect(`/account?notice=${encodeURIComponent(msg)}`);
}
