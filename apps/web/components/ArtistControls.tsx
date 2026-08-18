"use client";

import { useTransition } from "react";
import { UNIVERSE_STATES } from "@/lib/options";
import { suppressArtist, updateUniverseState } from "@/app/actions";

export function ArtistControls({ artistId, universeState }: { artistId: string; universeState: string }) {
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="input max-w-[180px]"
        defaultValue={universeState}
        disabled={pending}
        onChange={(event) => start(() => updateUniverseState(artistId, event.target.value))}
      >
        {UNIVERSE_STATES.map((state) => (
          <option key={state} value={state}>
            {state.replace(/_/g, " ")}
          </option>
        ))}
      </select>
      {universeState !== "SUPPRESSED" && (
        <button className="btn-ghost text-rose-300" disabled={pending} onClick={() => start(() => suppressArtist(artistId))}>
          Suppress
        </button>
      )}
    </div>
  );
}
