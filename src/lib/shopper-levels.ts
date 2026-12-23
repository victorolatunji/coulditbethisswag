// Shopper levels, in one place (safe to use on any page).
// How many worlds a shopper can pick: new (not yet vetted) and vetted.
// Anyone can swap at any time: drop one, pick another. The database checks
// the same numbers: see
// supabase/migrations/20261223110000_worlds_first.sql.
export const NEW_SHOPPER_WORLDS = 3;
export const VETTED_SHOPPER_WORLDS = 9;
