"use server";
import { redirect } from "next/navigation";
import { changeMarket, deleteAccount } from "@/lib/account";
import { isUserError } from "@/lib/errors";
import { clearSessionCookie, requireReviewer, requireUser } from "../session";

export async function changeMarketAction(fd: FormData) {
  const u = await requireReviewer();
  const city = String(fd.get("city") ?? "");
  const state = String(fd.get("state") ?? "");
  let msg: string;
  try {
    const handle = await changeMarket(u.reviewerId, city ?? "", state ?? "", String(fd.get("budgetBand") ?? ""));
    msg = `Your new pseudonym is ${handle}. Your earlier reviews now show “Previously reviewed as…”.`;
  } catch (e) {
    msg = isUserError(e) ? e.message : "Something went wrong.";
  }
  redirect(`/account?notice=${encodeURIComponent(msg)}`);
}

export async function deleteAccountAction(fd: FormData) {
  const u = await requireUser();
  if (fd.get("confirm") !== "DELETE") redirect(`/account?notice=${encodeURIComponent("Type DELETE to confirm.")}`);
  await deleteAccount(u.id, u.reviewerId);
  await clearSessionCookie();
  redirect("/?deleted=1");
}
