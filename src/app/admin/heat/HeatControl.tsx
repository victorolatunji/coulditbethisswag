"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { HeatSetting } from "@/lib/heat";
import { createClient } from "@/lib/supabase/client";

// Where an item goes on Heat: left to the weekly count, shown as our pick
// (no rank), held at a place, or kept off.
export function HeatControl({ itemId, name, setting }: { itemId: string; name: string; setting: HeatSetting }) {
  const router = useRouter();
  const [value, setValue] = useState(setting);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  async function change(next: HeatSetting) {
    setValue(next);
    setSaving(true);
    setFailed(false);
    const pin = Number(next) || null;
    const { data, error } = await createClient()
      .from("items")
      .update({ heat_hidden: next === "hidden", on_heat: next === "pick", heat_pin: pin })
      .eq("id", itemId)
      .select("id");
    setSaving(false);
    if (error || !data?.length) {
      setValue(setting);
      return setFailed(true);
    }
    startRefresh(() => router.refresh());
  }

  return (
    <span className="flex-none text-right">
      <select
        aria-label={`Heat setting for ${name}`}
        value={value}
        disabled={saving || refreshing}
        onChange={(e) => change(e.target.value as HeatSetting)}
        className="h-8 w-[104px] border border-card-muted/40 bg-card px-1.5 text-[11px] font-semibold text-card-text disabled:opacity-50"
      >
        <option value="auto">Automatic</option>
        <option value="pick">Our pick</option>
        {Array.from({ length: 10 }, (_, i) => (
          <option key={i} value={`${i + 1}`}>
            Pin at {i + 1}
          </option>
        ))}
        <option value="hidden">Hidden</option>
      </select>
      {failed && (
        <small role="alert" className="block pt-0.5 text-[10px] text-card-down">
          Couldn&apos;t save
        </small>
      )}
    </span>
  );
}
