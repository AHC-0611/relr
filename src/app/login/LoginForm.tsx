"use client";
import { useActionState } from "react";
import { requestMagicLinkAction } from "@/server/actions/auth";
import type { FormState } from "@/server/actions/state";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestMagicLinkAction, {});
  if (state.ok) {
    return (
      <div className="space-y-3">
        <p className="notice-ok">{state.message}</p>
        {state.devLink && (
          <p className="notice-warn break-all text-xs">
            Dev mode (DEV_SHOW_MAGIC_LINKS): <a href={state.devLink} className="font-semibold underline">open sign-in link</a>
          </p>
        )}
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <label className="label" htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="email" required className="input" placeholder="you@example.com" />
      {state.error && <p className="field-error">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Sending…" : "Email me a sign-in link"}</button>
      <p className="hint">No password. We'll never show your email publicly.</p>
    </form>
  );
}
