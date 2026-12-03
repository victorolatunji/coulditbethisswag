import { createClient } from "@sanity/client";

// Sanity holds editorial content: Drop Feed posts, Heat Charts, The Files.
export const sanity = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || "replace-me",
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || "production",
  apiVersion: "2026-11-01",
  useCdn: true,
});
