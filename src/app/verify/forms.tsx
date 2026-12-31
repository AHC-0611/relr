"use client";
import { useActionState } from "react";
import { confirmEmailAction, saveOnboardingAction, startPaymentAction } from "@/server/actions/verify";
import type { FormState } from "@/server/actions/state";

export function ConfirmEmailStep() {
  const [state, action, pending] = useActionState<FormState, FormData>(confirmEmailAction, {});
  if (state.ok) {
    return (
      <div className="space-y-2">
        <p className="notice-ok">{state.message}</p>
        {state.devLink && <p className="notice-warn break-all text-xs">Test mode: <a href={state.devLink} className="font-semibold underline">open confirmation link</a></p>}
      </div>
    );
  }
  return (
    <form action={action} className="space-y-2">
      <p className="text-sm text-ink-soft">Your sign-in didn't share an email. Confirm one to continue. It stays private.</p>
      <div className="flex gap-2">
        <input name="email" type="email" required className="input" placeholder="you@example.com" />
        <button className="btn-primary shrink-0" disabled={pending}>Send link</button>
      </div>
      {state.error && <p className="field-error">{state.error}</p>}
    </form>
  );
}

export function OnboardingStep({ states, bands, roles, attestationText, cities }: { states: string[]; bands: string[]; roles: { value: string; label: string }[]; attestationText: string; cities: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveOnboardingAction, {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1.4fr]">
        <div>
          <label className="label" htmlFor="city">Town you're shopping in</label>
          <input id="city" name="city" required className="input" list="cities" placeholder="Massapequa" autoComplete="address-level2" />
          <datalist id="cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div>
          <label className="label" htmlFor="state">State</label>
          <select id="state" name="state" className="input" required defaultValue="NY">
            {states.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="budgetBand">Target budget</label>
          <select id="budgetBand" name="budgetBand" className="input" required defaultValue="">
            <option value="" disabled>Choose…</option>
            {bands.map((b) => <option key={b} value={b}>{b === "$250K" ? "Under $300K" : b}</option>)}
          </select>
        </div>
      </div>
      <p className="hint -mt-2">This sets your public name, like “Massapequa NY Buyer, $500K #1”.</p>
      <fieldset>
        <legend className="label">How will you be reviewing?</legend>
        <div className="space-y-1.5">
          {roles.map((r, i) => (
            <label key={r.value} className="flex items-start gap-2 text-sm">
              <input type="radio" name="role" value={r.value} defaultChecked={i === 0} className="mt-1" required />
              <span>{r.label}</span>
            </label>
          ))}
        </div>
        <p className="hint">Agents, investors and neighbors can review too, with a visible disclosure badge.</p>
      </fieldset>
      <label className="flex items-start gap-2 rounded-md border border-paper-line bg-paper p-3 text-sm">
        <input type="checkbox" name="attest" className="mt-1" required />
        <span>{attestationText}</span>
      </label>
      {state.error && <p className="field-error">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>Continue</button>
    </form>
  );
}

export function PayButton() {
  const [state, action, pending] = useActionState<FormState, FormData>(startPaymentAction, {});
  return (
    <form action={action} className="space-y-2">
      <button className="btn-primary" disabled={pending}>{pending ? "Opening checkout…" : "Get verified for $1"}</button>
      {state.error && <p className="field-error">{state.error}</p>}
    </form>
  );
}
