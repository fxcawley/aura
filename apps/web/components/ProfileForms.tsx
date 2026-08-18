"use client";

import { useRef, useTransition } from "react";
import { addContactCandidate, addIdentity, addSigningEvidence } from "@/app/actions";
import { CONTACT_CHANNELS, CONTACT_SOURCE_KINDS, IDENTITY_PLATFORMS, SIGNING_EVIDENCE_KINDS, SIGNING_VERDICTS } from "@/lib/options";

export function IdentityForm({ artistId }: { artistId: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  return (
    <form
      ref={ref}
      action={(formData) => start(async () => {
        await addIdentity(artistId, formData);
        ref.current?.reset();
      })}
      className="flex flex-wrap gap-2"
    >
      <select name="platform" className="input max-w-[160px]" defaultValue="SPOTIFY">
        {IDENTITY_PLATFORMS.map((platform) => <option key={platform} value={platform}>{platform}</option>)}
      </select>
      <input name="externalId" required className="input flex-1 min-w-[200px]" placeholder="Platform external ID" />
      <button className="btn-primary" disabled={pending}>Add identity</button>
    </form>
  );
}

export function ContactForm({ artistId }: { artistId: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  return (
    <form
      ref={ref}
      action={(formData) => start(async () => {
        await addContactCandidate(artistId, formData);
        ref.current?.reset();
      })}
      className="grid sm:grid-cols-2 gap-2"
    >
      <select name="channel" className="input" defaultValue="EMAIL">
        {CONTACT_CHANNELS.map((channel) => <option key={channel} value={channel}>{channel.replace(/_/g, " ")}</option>)}
      </select>
      <input name="value" required className="input" placeholder="Contact value" />
      <select name="sourceKind" className="input" defaultValue="MANUAL">
        {CONTACT_SOURCE_KINDS.map((sourceKind) => <option key={sourceKind} value={sourceKind}>{sourceKind.replace(/_/g, " ")}</option>)}
      </select>
      <input name="sourceUrl" required className="input" placeholder="Source URL" />
      <button className="btn-primary sm:col-span-2" disabled={pending}>Add contact</button>
    </form>
  );
}

export function SigningEvidenceForm({ artistId }: { artistId: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  return (
    <form
      ref={ref}
      action={(formData) => start(async () => {
        await addSigningEvidence(artistId, formData);
        ref.current?.reset();
      })}
      className="grid sm:grid-cols-2 gap-2"
    >
      <select name="kind" className="input" defaultValue="MANUAL">
        {SIGNING_EVIDENCE_KINDS.map((kind) => <option key={kind} value={kind}>{kind.replace(/_/g, " ")}</option>)}
      </select>
      <select name="verdict" className="input" defaultValue="AMBIGUOUS">
        {SIGNING_VERDICTS.map((verdict) => <option key={verdict} value={verdict}>{verdict.replace(/_/g, " ")}</option>)}
      </select>
      <input name="sourceUrl" required className="input sm:col-span-2" placeholder="Source URL" />
      <textarea name="rawText" required rows={3} className="input sm:col-span-2" placeholder="Source text" />
      <button className="btn-primary sm:col-span-2" disabled={pending}>Add evidence</button>
    </form>
  );
}
