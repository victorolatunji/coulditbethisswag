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
    name: p?.display_name || email.split("@")[0],
    city: p?.city ?? "",
    photo: p?.avatar_url ?? null,
    currency: p?.currency ?? "USD",
    sizes: (p?.sizes as Record<string, string> | null) ?? {},
    worlds: p?.worlds ?? [],
    role: p?.role ?? "client",
    since: p?.created_at ? new Date(p.created_at).getFullYear() : null,
  };
});
