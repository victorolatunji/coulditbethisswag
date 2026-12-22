"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SavedSearch } from "@/lib/items-server";
import { createClient } from "@/lib/supabase/client";

// Searches you kept: tap to run one again, × to remove it
export function SavedSearches({ searches }: { searches: SavedSearch[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove(id: string) {
    setBusy(true);
    setError("");
    const { error } = await createClient().from("saved_searches").delete().eq("id", id);
    setBusy(false);
    if (error) return setError("Couldn't remove it. Try again.");
    router.refresh();
  }

  if (!searches.length) return <p className="text-[12.5px] text-card-muted">No saved searches yet.</p>;
  return (
    <>
      <ul>
        {searches.map((s) => (
          <li key={s.id} className="flex items-center">
            <Link href={`/search?q=${encodeURIComponent(s.query)}`} className="min-w-0 flex-1 truncate py-1.5 text-[13px]">
              {s.query}
            </Link>
            <button type="button" disabled={busy} onClick={() => remove(s.id)} aria-label={`Remove ${s.query}`} className="grid size-8 flex-none place-items-center text-[16px] text-card-muted">
              ×
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-[12px] text-card-down">
          {error}
        </p>
      )}
    </>
  );
}
