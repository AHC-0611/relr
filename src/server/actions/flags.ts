"use server";
import { redirect } from "next/navigation";
import { flagLinkOrSold } from "@/lib/reviews";
import { isUserError } from "@/lib/errors";
import { currentUser } from "../session";

export async function flagAction(formData: FormData) {
  const back = String(formData.get("back") ?? "/");
  const u = await currentUser();
  if (!u || u.tier < 2 || !u.reviewerId) redirect(`/verify`);
  const kind = formData.get("kind") === "sold" ? "sold" : "dead_link";
  let msg = "Thanks — your flag was recorded.";
  try {
    const r = await flagLinkOrSold(u.reviewerId, String(formData.get("propertyId")), kind, String(formData.get("linkId") || "") || undefined);
    if (r.already) msg = "You already flagged this.";
  } catch (e) {
    msg = isUserError(e) ? e.message : "Something went wrong.";
  }
  redirect(`${back}?notice=${encodeURIComponent(msg)}`);
}
