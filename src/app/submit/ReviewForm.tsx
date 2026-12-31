"use client";
import { useActionState, useMemo, useState } from "react";
import { parseAddressFromListingUrl } from "@/lib/listing-address";
import { editReviewAction, submitReviewAction } from "@/server/actions/reviews";
import type { FormState } from "@/server/actions/state";

export interface ReviewFormProps {
  mode: "create" | "edit";
  reviewId?: string;
  tags: string[];
  allowAskingPrice: boolean;
  disclosed: boolean;
  states: string[];
  defaults: {
    listingUrl?: string;
    street?: string;
    unit?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    visitType?: string;
    priceOpinionUsd?: number;
    askingPriceUsd?: number | null;
    tags?: string[];
    commentary?: string;
  };
  cities: string[];
}

function Err({ s, k }: { s: FormState; k: string }) {
  return s.fieldErrors?.[k] ? <p className="field-error">{s.fieldErrors[k]}</p> : null;
}

export function ReviewForm(props: ReviewFormProps) {
  const [state, action, pending] = useActionState<FormState, FormData>(props.mode === "create" ? submitReviewAction : editReviewAction, {});
  const d = props.defaults;
  const [text, setText] = useState(d.commentary ?? "");
  const [tags, setTags] = useState<string[]>(d.tags ?? []);
  const [url, setUrl] = useState(d.listingUrl ?? "");
  const [editing, setEditing] = useState(!!state.fieldErrors?.address);
  const found = useMemo(() => parseAddressFromListingUrl(url), [url]);
  // A prefilled address (reviewing a home from its page) wins over what the link says
  const prefilled = d.street ? { street: d.street, unit: d.unit ?? null, city: d.city ?? "", state: d.state ?? "", postalCode: d.postalCode ?? null } : null;
  const addr = prefilled ?? found;
  // Address fields only appear when the link has no address, the person taps Change, or the server asks for them
  const showFields = editing || (!!url.trim() && !addr) || !!state.fieldErrors?.address;
  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length >= 4 ? cur : [...cur, t]));

  return (
    <form action={action} className="space-y-6">
      {props.reviewId && <input type="hidden" name="reviewId" value={props.reviewId} />}
      {state.error && <p className="notice-error">{state.error}</p>}

      {props.mode === "create" && (
        <fieldset className="card space-y-4 p-5">
          <legend className="px-1 text-lg font-bold">1. The listing</legend>
          <div>
            <label className="label" htmlFor="listingUrl">Public listing link</label>
            <input id="listingUrl" name="listingUrl" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} className="input" placeholder="https://www.zillow.com/homedetails/…" />
            <p className="hint">Zillow, Realtor.com, Trulia, Redfin, Homes.com or any public listing site. We read the address from the link itself — we never visit or copy the page.</p>
            <Err s={state} k="listingUrl" />
          </div>

          {addr && !showFields && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-sage/30 bg-sage-light px-4 py-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-sage">Address from the link</p>
                <p className="font-semibold text-ink">
                  {addr.street}{addr.unit ? `, ${addr.unit}` : ""}, {addr.city}, {addr.state}{addr.postalCode ? ` ${addr.postalCode}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => setEditing(true)} className="btn-quiet text-sm underline">Change</button>
              <input type="hidden" name="street" value={addr.street} />
              <input type="hidden" name="unit" value={addr.unit ?? ""} />
              <input type="hidden" name="city" value={addr.city} />
              <input type="hidden" name="state" value={addr.state} />
              <input type="hidden" name="postalCode" value={addr.postalCode ?? ""} />
            </div>
          )}

          {showFields && (
            <>
              {url && !addr && <p className="text-sm text-ink-soft">This link doesn't include the address, so please type it.</p>}
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                <div>
                  <label className="label" htmlFor="street">Street address</label>
                  <input id="street" name="street" required defaultValue={addr?.street ?? d.street} className="input" placeholder="123 Main St" autoComplete="off" />
                </div>
                <div>
                  <label className="label" htmlFor="unit">Unit (optional)</label>
                  <input id="unit" name="unit" defaultValue={addr?.unit ?? d.unit} className="input" placeholder="Apt 2B" />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                <div>
                  <label className="label" htmlFor="city">City / town</label>
                  <input id="city" name="city" required defaultValue={addr?.city ?? d.city} className="input" list="cities" />
                  <datalist id="cities">{props.cities.map((c) => <option key={c} value={c} />)}</datalist>
                </div>
                <div>
                  <label className="label" htmlFor="state">State</label>
                  <select id="state" name="state" required defaultValue={addr?.state ?? d.state ?? props.states[0]} className="input">
                    {props.states.map((st) => <option key={st}>{st}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="postalCode">ZIP (optional)</label>
                  <input id="postalCode" name="postalCode" inputMode="numeric" maxLength={10} defaultValue={addr?.postalCode ?? d.postalCode} className="input" />
                </div>
              </div>
            </>
          )}
          <p className="hint">The address is the public identifier for the home page here. Links from different sites for the same address are merged.</p>
        </fieldset>
      )}

      <fieldset className="card space-y-5 p-5">
        <legend className="px-1 text-lg font-bold">{props.mode === "create" ? "2. Your review" : "Edit your review"}</legend>
        <div>
          <span className="label">How did you see it?</span>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="visitType" value="in_person" required defaultChecked={d.visitType === "in_person"} /> Toured in person</label>
            <label className="flex items-center gap-2"><input type="radio" name="visitType" value="online_only" defaultChecked={d.visitType === "online_only"} /> Reviewed online only</label>
          </div>
          <Err s={state} k="visitType" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="priceOpinionUsd">What I would pay</label>
            <input id="priceOpinionUsd" name="priceOpinionUsd" required inputMode="numeric" defaultValue={d.priceOpinionUsd} className="input" placeholder="465000" />
            <p className="hint">Your personal opinion in whole dollars. Not an appraisal or an offer.</p>
            <Err s={state} k="priceOpinionUsd" />
          </div>
          {props.allowAskingPrice && (
            <div>
              <label className="label" htmlFor="askingPriceUsd">Asking price when I viewed this listing (optional)</label>
              <input id="askingPriceUsd" name="askingPriceUsd" inputMode="numeric" defaultValue={d.askingPriceUsd ?? ""} className="input" placeholder="499000" />
              <p className="hint">Shown as “user-reported on [date]; unverified, check linked listing.”</p>
              <Err s={state} k="askingPriceUsd" />
            </div>
          )}
        </div>
        <div>
          <span className="label">Tags (pick 1 to 4)</span>
          <div className="flex flex-wrap gap-2">
            {props.tags.map((t) => (
              <label key={t} className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${tags.includes(t) ? "border-brick bg-brick-light text-brick-dark" : "border-paper-line bg-white text-ink-soft"}`}>
                <input type="checkbox" name="tags" value={t} checked={tags.includes(t)} onChange={() => toggle(t)} className="sr-only" />
                {t}
              </label>
            ))}
          </div>
          <Err s={state} k="tags" />
        </div>
        <div>
          <label className="label" htmlFor="commentary">Your opinion</label>
          <textarea id="commentary" name="commentary" required minLength={80} maxLength={1200} rows={7} value={text} onChange={(e) => setText(e.target.value)} className="input" placeholder="What stood out on the tour or listing? How did you land on your price? Why did you pass?" />
          <div className="flex justify-between">
            <p className="hint">Share what you observed about price, layout or condition. Describe observations, not accusations. No names or personal details.</p>
            <p className={`hint shrink-0 ${text.trim().length < 80 ? "text-brick" : ""}`}>{text.trim().length}/1,200</p>
          </div>
          <Err s={state} k="commentary" />
        </div>
        <label className="flex items-start gap-2 rounded-md border border-paper-line bg-paper p-3 text-sm">
          <input type="checkbox" name="conflict" required className="mt-1" />
          <span>I don't own this home, I don't represent the seller, and I haven't been paid or offered anything for this review.</span>
        </label>
        <Err s={state} k="conflict" />
        {props.disclosed && props.mode === "create" && (
          <label className="flex items-start gap-2 rounded-md border border-amber/30 bg-amber-light p-3 text-sm">
            <input type="checkbox" name="competitor" required className="mt-1" />
            <span>This isn't my own listing or one that directly competes with a listing I or my brokerage represent.</span>
          </label>
        )}
      </fieldset>

      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>{pending ? "Submitting…" : props.mode === "create" ? "Submit review" : "Save edit"}</button>
        <p className="hint">Reviews are screened, and new reviewers' first 3 reviews are checked by a person before they appear.</p>
      </div>
    </form>
  );
}
