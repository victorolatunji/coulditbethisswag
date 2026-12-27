import "server-only";
import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { isTest, paymentsOn } from "@/lib/payments";
import { getMyShopper } from "@/lib/requests";
import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";

// A shopper's payout account at Stripe. They add their bank details and ID in
// Stripe's own form: we never see or keep them, only whether they can be paid.
export type PayoutState = "none" | "started" | "checking" | "ready";

const include: Stripe.V2.Core.AccountRetrieveParams.Include[] = ["configuration.recipient", "requirements"];

// for Profile: null when payments aren't set up here
export async function getPayoutState(shopperId: string): Promise<PayoutState | null> {
  if (!paymentsOn()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("payout_accounts").select("status").eq("shopper_id", shopperId).eq("test", isTest()).maybeSingle();
  if (error) return null;
  return (data?.status as PayoutState | undefined) ?? "none";
}

// what the shopper still has to give Stripe, in our words
export type Need = "details" | "bank" | "id";
export type Payout = { state: PayoutState; needs: Need[] };

function needsOf(account: Stripe.V2.Core.Account): Need[] {
  const asked = (account.requirements?.entries ?? []).filter((e) => e.awaiting_action_from === "user").map((e) => e.description);
  const kind = (d: string): Need => (/document|liveness/.test(d) ? "id" : /external_account|outbound_destination/.test(d) ? "bank" : "details");
  const kinds = new Set(asked.map(kind));
  return (["details", "bank", "id"] as const).filter((k) => kinds.has(k));
}

function stateOf(account: Stripe.V2.Core.Account): Exclude<PayoutState, "none"> {
  if (account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status === "active") return "ready";
  // something is still needed from the shopper, or Stripe is looking at it
  return needsOf(account).length ? "started" : "checking";
}

async function accountId(shopperId: string) {
  const { data, error } = await createServiceClient()
    .from("payout_accounts")
    .select("account_id")
    .eq("shopper_id", shopperId)
    .eq("test", isTest())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.account_id as string | undefined) ?? null;
}

async function save(shopperId: string, account: Stripe.V2.Core.Account) {
  const { data, error } = await createServiceClient().rpc("save_payout_account", {
    p_shopper: shopperId,
    p_test: isTest(),
    p_account: account.id,
    p_status: stateOf(account),
  });
  if (error) throw new Error(error.message);
  return data as string;
}

// asks Stripe how the account is now, and keeps the answer
export async function refreshPayout(shopperId: string): Promise<Payout> {
  const id = await accountId(shopperId);
  if (!id) return { state: "none", needs: [] };
  const account = await getStripe().v2.core.accounts.retrieve(id, { include });
  await save(shopperId, account);
  return { state: stateOf(account), needs: needsOf(account) };
}

// Stripe says this account changed. True: it can be paid.
export async function refreshAccount(id: string) {
  const { data, error } = await createServiceClient().from("payout_accounts").select("shopper_id").eq("account_id", id).eq("test", isTest()).maybeSingle();
  if (error) throw new Error(error.message);
  return !!data && (await refreshPayout(data.shopper_id)).state === "ready";
}

type Shopper = { id: string; name: string; city: string };

// their account at Stripe, made the first time they open the page
async function openAccount(shopper: Shopper, email: string) {
  const old = await accountId(shopper.id);
  if (old) return old;
  const code = shopper.city.match(/, ([A-Z]{2})$/)?.[1] ?? "CA";
  const country = code === "UK" ? "GB" : code;
  const params: Stripe.V2.Core.AccountCreateParams = {
    contact_email: email,
    display_name: shopper.name,
    dashboard: "express",
    // a shopper is a person, with a job title that fits: Stripe's form would
    // suggest "CEO, Manager, Partner"
    identity: { country, entity_type: "individual", individual: { relationship: { title: "Personal shopper" } } },
    configuration: {
      recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
      // outside Canada, Stripe only pays accounts that could take cards too. We
      // never use that part, but they answer a few more questions for it.
      ...(country !== "CA" && {
        merchant: { mcc: "7299", capabilities: { card_payments: { requested: true } } }, // 7299: personal services
      }),
    },
    defaults: {
      responsibilities: { fees_collector: "application", losses_collector: "application" },
      // filled in for them. Always the real address: Stripe says no to localhost.
      profile: { business_url: "https://coulditbethis.com", product_description: "Personal shopping for clients of CouldItBeThis" },
    },
    metadata: { shopper: shopper.id },
    include,
  };
  const account = await getStripe().v2.core.accounts.create(params, {
    // two quick taps make one account
    idempotencyKey: `payout-account/${createHash("sha256").update(JSON.stringify(params)).digest("hex")}`,
  });
  return save(shopper.id, account);
}

// Lets Stripe's form show inside our page, for this shopper only
export async function payoutSession(shopper: Shopper, email: string) {
  const session = await getStripe().accountSessions.create({
    account: await openAccount(shopper, email),
    components: { account_onboarding: { enabled: true }, notification_banner: { enabled: true } },
  });
  return session.client_secret;
}

// Stripe's own page: their payouts once all is done. Before that, the same
// form, for phones where it can't open inside ours. Each link works once.
export async function payoutPage(shopper: Shopper, email: string, origin: string) {
  const account = await openAccount(shopper, email);
  const ready = (await refreshPayout(shopper.id)).state === "ready";
  const again = `${origin}/api/payouts/again`;
  const link = await getStripe().v2.core.accountLinks.create({
    account,
    use_case: ready
      ? { type: "account_dashboard", account_dashboard: { refresh_url: again } }
      : {
          type: "account_onboarding",
          account_onboarding: {
            collection_options: { fields: "eventually_due" }, // everything at once, not a second round later
            refresh_url: again,
            return_url: `${origin}/api/payouts/back`,
          },
        },
  });
  return link.url;
}

// who's asking: a signed-in shopper, or the answer to send instead
export async function payoutShopper(): Promise<{ me: Shopper; email: string; no: null } | { me: null; email: null; no: Response }> {
  const no = (error: string, status: number) => ({ me: null, email: null, no: Response.json({ error }, { status }) });
  if (!paymentsOn()) return no("Payouts aren't open yet.", 503);
  const { data: auth } = await (await createClient()).auth.getClaims();
  const me = auth?.claims ? await getMyShopper() : null;
  if (!me || !auth?.claims.email) return no("Sign in first.", 401);
  if (me.suspended) return no("Your account is suspended. Message our team.", 403);
  return { me, email: auth.claims.email, no: null };
}
