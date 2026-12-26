import { DEFAULT_CURRENCY } from "@/lib/catalog";
import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const SIZE_FIELDS = [
  { id: "shoes", label: "Shoes", placeholder: "e.g. UK 9 / US 10" },
  { id: "tops", label: "Tops", placeholder: "e.g. L" },
  { id: "bottoms", label: "Bottoms", placeholder: "e.g. 32" },
  { id: "ring", label: "Ring", placeholder: "e.g. S" },
] as const;

export type MyProfile = {
  id: string;
  email: string;
  name: string;
  city: string;
  photo: string | null;
  currency: string;
  sizes: Record<string, string>;
  worlds: string[];
  role: "client" | "shopper" | "admin";
  since: number | null;
};

// the notification switches; the names are the columns of notify_settings
export type NotifySettings = Record<"quotes" | "messages" | "drops" | "news" | "requests" | "deals" | "shopper_news", boolean>;
const NOTIFY_DEFAULTS: NotifySettings = { quotes: true, messages: true, drops: true, news: false, requests: true, deals: true, shopper_news: false };

export async function getNotifySettings(): Promise<NotifySettings> {
  const me = await getMyProfile();
  if (!me) return NOTIFY_DEFAULTS;
  const { data } = await (await createClient())
    .from("notify_settings")
    .select("quotes, messages, drops, news, requests, deals, shopper_news")
    .eq("user_id", me.id)
    .maybeSingle();
  return data ?? NOTIFY_DEFAULTS;
}

// the signed-in person's own profile (null when signed out)
export const getMyProfile = cache(async (): Promise<MyProfile | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return null;
  const { data: p } = await supabase.from("profiles").select("*").eq("id", claims.sub).maybeSingle();
  const email = (claims.email as string | undefined) ?? "";
  return {
    id: claims.sub,
    email,
    name: p?.display_name ?? "", // "": they never gave one
    city: p?.city ?? "",
    photo: p?.avatar_url ?? null,
    currency: p?.currency ?? DEFAULT_CURRENCY,
    sizes: (p?.sizes as Record<string, string> | null) ?? {},
    worlds: p?.worlds ?? [],
    role: p?.role ?? "client",
    since: p?.created_at ? new Date(p.created_at).getFullYear() : null,
  };
});
