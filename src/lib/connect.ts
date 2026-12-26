import type { StripeConnectInstance } from "@stripe/connect-js";

// Stripe's form inside our pages, in our colours. One for each sign-in: it
// belongs to the shopper who opened it.
let open: { user: string; connect: Promise<StripeConnectInstance> } | null = null;

// our colours right now (light or dark), small text and square corners
export function connectLook() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    overlays: "dialog" as const,
    variables: {
      fontFamily: "Inter, system-ui, sans-serif",
      fontSizeBase: "12px",
      bodyMdFontSize: "12px",
      bodySmFontSize: "11px",
      labelMdFontSize: "11px",
      labelSmFontSize: "10px",
      headingXlFontSize: "16px",
      headingLgFontSize: "14px",
      headingMdFontSize: "13px",
      headingSmFontSize: "12px",
      headingXsFontSize: "11px",
      buttonLabelFontSize: "11px",
      buttonLabelFontWeight: "600",
      badgeLabelFontSize: "10px",
      spacingUnit: "8px",
      buttonPaddingY: "8px",
      inputFieldPaddingY: "6px",
      borderRadius: "0px",
      buttonBorderRadius: "0px",
      formBorderRadius: "0px",
      badgeBorderRadius: "0px",
      overlayBorderRadius: "0px",
      colorPrimary: v("--card-accent"),
      colorBackground: v("--card"),
      colorText: v("--card-text"),
      colorSecondaryText: v("--card-muted"),
      colorDanger: v("--card-down"),
      colorBorder: v("--card-muted"),
      buttonPrimaryColorBackground: v("--card-accent"),
      buttonPrimaryColorBorder: v("--card-accent"),
      buttonPrimaryColorText: v("--card-accent-text"),
      buttonSecondaryColorBackground: v("--card"),
      buttonSecondaryColorBorder: v("--card-accent"),
      buttonSecondaryColorText: v("--card-heading"),
      actionPrimaryColorText: v("--card-heading"),
      formAccentColor: v("--card-accent"),
      formBackgroundColor: v("--card"),
      formHighlightColorBorder: v("--card-accent"),
      formPlaceholderTextColor: v("--card-muted"),
      offsetBackgroundColor: v("--surface"),
    },
  };
}

export function getConnect(user: string) {
  if (open?.user === user) return open.connect;
  closeConnect();
  const connect = import("@stripe/connect-js/pure").then(async ({ loadConnectAndInitialize }) => {
    const connect = loadConnectAndInitialize({
      publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!,
      fetchClientSecret: async () => {
        const answer = await fetch("/api/payouts/session", { method: "POST" }).then((r) => r.json());
        if (!answer.secret) throw new Error(answer.error);
        return answer.secret;
      },
      appearance: connectLook(),
      fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" }],
      locale: "en-US", // like the rest of the app
    });
    // fails when Stripe's script can't load (its types leave this one out)
    await (connect as StripeConnectInstance & { debugInstance: () => Promise<unknown> }).debugInstance();
    return connect;
  });
  open = { user, connect };
  connect.catch(() => {
    if (open?.connect === connect) open = null; // no connection: the next try starts again
  });
  return connect;
}

// signing out: the next person on this phone can't see it
export function closeConnect() {
  open?.connect.then((c) => c.logout()).catch(() => {});
  open = null;
}
