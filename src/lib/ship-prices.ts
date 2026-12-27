// The parcel sizes a shopper picks from when quoting. The app
// estimates shipping for each: our team edits those in the admin app, in CA$.
// cm: the usual packed size, our estimate, which the shopper can change.
export const PARCELS = [
  { id: "small", label: "Small", text: "A tee or cap", cm: [30, 25, 8] },
  { id: "shoebox", label: "Shoebox", text: "Shoes or a small bag", cm: [36, 26, 16] },
  { id: "large", label: "Large", text: "A coat or big bag", cm: [45, 35, 15] },
] as const;
export type Parcel = (typeof PARCELS)[number]["id"];

export const AREAS = [
  { id: "home", label: "Same country" },
  { id: "us_ca", label: "Canada and US" },
  { id: "world", label: "Anywhere else" },
] as const;
export type Area = (typeof AREAS)[number]["id"];

// what the client picks on the request
export const SPEEDS = [
  { id: "standard", label: "Standard" },
  { id: "express", label: "Express" },
] as const;
export type Speed = (typeof SPEEDS)[number]["id"];

export type ShipPrice = { parcel: Parcel; area: Area; speed: Speed; price: number; estimate: boolean };

// one size for one request, from the database (quote_shipping)
export type SizePrice = { parcel: Parcel; price: number; fits: boolean };
