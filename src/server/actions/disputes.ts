"use server";
import { redirect } from "next/navigation";
import { createOwnerResponse, createReport } from "@/lib/disputes";
import { isUserError } from "@/lib/errors";
import { currentUser, requestMeta } from "../session";

function back(fd: FormData, params: Record<string, string>) {
  const q = new URLSearchParams();
  for (const k of ["review", "property"]) if (fd.get(k)) q.set(k, String(fd.get(k)));
  for (const [k, v] of Object.entries(params)) q.set(k, v);
  return `/dispute?${q.toString()}`;
}

export async function reportAction(fd: FormData) {
  const { ip } = await requestMeta();
  const reviewId = String(fd.get("review") || "");
  const propertyId = String(fd.get("property") || "");
  let dest: string;
  try {
    const r = await createReport(
      {
        targetType: reviewId ? "review" : "property",
        targetId: reviewId || propertyId,
        reporterType: fd.get("reporterType") === "owner_agent" ? "owner_agent" : "visitor",
        reasonCode: String(fd.get("reasonCode") ?? ""),
        details: String(fd.get("details") ?? ""),
        disputedStatement: String(fd.get("disputedStatement") ?? ""),
      },
      ip,
    );
    dest = back(fd, { done: r.priority === "legal" ? "legal" : "report" });
  } catch (e) {
    dest = back(fd, { error: isUserError(e) ? e.message : "Something went wrong." });
  }
  redirect(dest);
}

export async function ownerResponseAction(fd: FormData) {
  const u = await currentUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(back(fd, {}))}`);
  let dest: string;
  try {
    await createOwnerResponse(u, String(fd.get("property") ?? ""), fd.get("role") === "listing_agent" ? "listing_agent" : "owner", String(fd.get("body") ?? ""), fd.get("authority") === "on");
    dest = back(fd, { done: "response" });
  } catch (e) {
    dest = back(fd, { error: isUserError(e) ? e.message : "Something went wrong." });
  }
  redirect(dest);
}
