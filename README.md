# CouldItBeThisSWAG

You name it, we find it. Mobile-first personal shopping and styling marketplace.

## Run it

```bash
npm run dev
```

Then open http://localhost:3000 (on your phone: use your computer's local IP, same Wi-Fi).

## What's here

- `src/app/globals.css` – brand tokens (colours, fonts) for light and dark mode
- `src/components/brand/Wordmark.tsx` – the logo, from the brand kit SVGs
- `src/components/ui/` – status pills, product card, floating nav with the "?" button, loading and empty states
- `src/app/manifest.ts` + `src/app/icons/` – makes it installable as an app
- `src/lib/` – Supabase, Stripe and Sanity clients (keys go in `.env.local`)

## Brand rules baked in

- One cobalt only: Midnight Cobalt `#0A1F5C`. No lighter cobalts. No bone.
- Light mode: cobalt background, cool grey cards, white accents.
- Dark mode: deep ink background, cobalt only in filled shapes.
- Follows the phone's light/dark setting automatically.
- Anton (always uppercase, small) for headings, Inter for everything else.
- No prices anywhere. Items show Sourceable / Rare / Resale only.

## Keys

```bash
cp .env.example .env.local
```

Fill in `.env.local` with your Supabase, Stripe (test keys) and Sanity values.
