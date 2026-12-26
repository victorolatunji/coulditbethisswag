import { DEAL_STAGES, STAGE_KEYS } from "@/lib/chats";
import { trackingUrl } from "@/lib/couriers";
import { PAY_IN_CAD } from "@/lib/pay-words";
import { SITE_URL } from "@/lib/site";

// The words and the look of the emails the app sends by itself. Same look as
// the account emails in supabase/templates. When each one goes is decided in
// the database (see the deal_timers_emails migration).

export type EmailJob = {
  side: "client" | "shopper" | "admin";
  kind: string;
  deal: string | null;
  data: Record<string, unknown>;
};

type Words = {
  label: string; // the small grey line on top
  title: string;
  subject: string;
  lines: string[];
  rows?: [string, string][];
  button: { label: string; href: string };
  note?: string;
};

const REFUND = "If you paid for it, you get a full refund.";

function words({ side, kind, deal, data }: EmailJob): Words {
  // one line only, and not too long for a subject
  const text = (k: string, max = 80) => (typeof data[k] === "string" ? (data[k] as string).replace(/\s+/g, " ").trim().slice(0, max) : "");
  const list = (k: string) => (Array.isArray(data[k]) ? (data[k] as unknown[]).map((x) => String(x).replace(/\s+/g, " ").trim().slice(0, 80)) : []);
  const item = text("item") || "your piece";
  const who = text("with") || (side === "client" ? "Your shopper" : "Your client");
  const stage = DEAL_STAGES[STAGE_KEYS.indexOf(text("stage") as (typeof STAGE_KEYS)[number])] ?? "the same step";
  const chat = { label: "Open the deal chat", href: `${SITE_URL}${side === "shopper" ? "/shopper" : ""}/chats/${deal}` };
  const label = side === "client" ? "Your order" : "Your deal";

  switch (kind) {
    case "start_last":
      return {
        label,
        title: "Last day to start",
        subject: `Last day to start: ${item}`,
        lines: [`${who} accepted your quote for ${item}, but it hasn't moved to Sourcing yet.`, "Start within a day, or the deal is cancelled."],
        button: chat,
        note: "Can't get it? Tap Can't complete this deal in the chat, so your client knows.",
      };
    case "stuck":
      return {
        label,
        title: "Any update?",
        subject: `Any update on ${item}?`,
        lines: [`${item} has been at ${stage} for a few days, and ${who} is waiting.`, "Move it to the next step, or send a message to say how it's going."],
        button: chat,
      };
    case "cancel_ask":
      return {
        label,
        title: "Cancel request",
        subject: `Answer needed: cancel request for ${item}`,
        lines: [`${who} asked to cancel ${item}. Agree or decline in the deal chat.`, "With no answer within 24 hours of the request, the deal is cancelled."],
        button: chat,
      };
    case "shipped": {
      const courier = text("courier");
      const tracking = text("tracking");
      const url = trackingUrl(courier, tracking);
      const rows: [string, string][] = [];
      if (courier) rows.push(["Courier", courier]);
      if (tracking) rows.push(["Tracking number", tracking]);
      if (text("city")) rows.push(["Going to", text("city")]);
      return {
        label,
        title: data.updated ? "New tracking details" : "It's on its way",
        subject: data.updated ? `New tracking details: ${item}` : `Shipped: ${item}`,
        lines: [
          data.updated ? `${who} changed the tracking details for ${item}. Use these ones.` : `${who} has shipped ${item}.`,
          ...(tracking ? [] : ["The tracking number will be in your deal chat."]),
        ],
        rows,
        button: url ? { label: "Track it", href: url } : chat,
        note: `When it arrives, check it, then tap Item arrived in your deal chat: ${chat.href}`,
      };
    }
    case "charged": {
      const total = `CA$${Number(data.total).toFixed(2)}`;
      return {
        label,
        title: "Your card was charged",
        subject: `Paid: ${item}`,
        lines: [
          data.luxury
            ? `Your payment for ${item} went through. ${who} starts sourcing once it's confirmed, in about a week.`
            : `${who} has started sourcing ${item}, so your card was charged.`,
          ...(data.abroad ? [PAY_IN_CAD] : []),
        ],
        rows: [["Total", total]],
        button: chat,
        ...(data.test ? { note: "This was a test payment. No real money was taken." } : {}),
      };
    }
    case "delivered":
      return {
        label,
        title: "It's delivered",
        subject: `Delivered: ${item}`,
        lines: [`${who} marked ${item} as delivered. Check it, then tap Item arrived in your deal chat, or report a problem.`],
        button: chat,
        note: "If you do neither, the deal finishes by itself in 3 days. You can't report a problem after that.",
      };
    case "arrived_last":
      return {
        label,
        title: "Last day to check it",
        subject: `Last day to check: ${item}`,
        lines: [
          `${item} was marked as delivered. Tap Item arrived if it's right, or report a problem.`,
          "If you do neither, the deal finishes by itself within a day. You can't report a problem after that.",
        ],
        button: chat,
      };
    case "not_started":
      return side === "client"
        ? {
            label,
            title: "Deal cancelled",
            subject: `Cancelled: ${item}`,
            lines: [`${who} didn't start on ${item} within 3 days, so the deal was cancelled. ${REFUND}`, "Still want it? Send a new request, to one shopper or to all of them."],
            button: { label: "Request it again", href: `${SITE_URL}/request` },
          }
        : {
            label,
            title: "Deal cancelled",
            subject: `Cancelled: ${item}`,
            lines: [`${item} for ${who} didn't move to Sourcing within 3 days, so the deal was cancelled.`],
            button: { label: "See your deals", href: `${SITE_URL}/shopper/deals` },
          };
    case "cancel_unanswered":
      return {
        label,
        title: "Deal cancelled",
        subject: `Cancelled: ${item}`,
        lines:
          side === "client"
            ? [`${who} didn't answer your cancel request within 24 hours, so the deal for ${item} was cancelled. ${REFUND}`]
            : [`${who} asked to cancel ${item} and there was no answer within 24 hours, so the deal was cancelled.`],
        button: chat,
      };
    case "finished":
      return {
        label,
        title: "Deal finished",
        subject: `Finished: ${item}`,
        lines: [`${item} was delivered 3 days ago and no problem was reported, so the deal finished by itself.`],
        button: { ...chat, label: "Read the chat" },
      };
    case "done":
      return {
        label,
        title: "Deal finished",
        subject: `Finished: ${item}`,
        lines: [
          data.reviewed
            ? `Our team reviewed the problem reported on ${item}, and the deal is finished. The decision is in your deal chat.`
            : side === "client"
              ? `Your deal with ${who} for ${item} is finished. Thanks for using CouldItBeThis.`
              : data.by === "client"
                ? `${who} confirmed that ${item} arrived, so the deal is finished.`
                : `Your deal with ${who} for ${item} is finished.`,
        ],
        button: { ...chat, label: "Read the chat" },
      };
    case "ended": {
      const mine = data.by === side;
      const line = data.reviewed
        ? `Our team reviewed the problem reported on ${item} and closed the deal.`
        : data.by === "admin"
          ? `Our team cancelled the deal for ${item}.`
          : data.agreed
            ? side === "client"
              ? `${who} agreed to cancel your deal for ${item}.`
              : `You agreed to cancel ${item} with ${who}.`
            : mine
              ? `You cancelled your deal with ${who} for ${item}.`
              : data.reason === "cant_get"
                ? `${who} couldn't get ${item}, so the deal was cancelled.`
                : data.reason === "failed_auth"
                  ? `${item} failed ${who}'s authenticity check, so the deal was cancelled.`
                  : `${who} cancelled the deal for ${item}. There's nothing you need to do.`;
      return {
        label,
        title: data.reviewed ? "Deal closed" : "Deal cancelled",
        subject: `${data.reviewed ? "Closed" : "Cancelled"}: ${item}`,
        lines: [side === "client" ? `${line} ${REFUND}` : line],
        button: { ...chat, label: "Read the chat" },
      };
    }
    case "request_ask":
    case "request_closed": {
      const items = list("items");
      const many = items.length > 1;
      const asking = kind === "request_ask";
      return {
        label: many ? "Your requests" : "Your request",
        title: asking ? `Still want ${many ? "these" : "this"}?` : `Request${many ? "s" : ""} closed`,
        subject: asking ? `Still want ${many ? `these ${items.length} pieces` : items[0]}?` : many ? `${items.length} requests closed` : `Request closed: ${items[0]}`,
        lines: asking
          ? [`You haven't accepted a quote ${many ? "on these" : `for ${items[0]}`} yet.`, `Tap Keep it open in Orders, or ${many ? "they close" : "it closes"} in 7 days.`]
          : [`${many ? "These were" : `${items[0]} was`} open for 3 weeks or more with no quote accepted, so we closed ${many ? "them" : "it"}. Ask again any time.`],
        rows: many ? items.map((x, i) => [String(i + 1), x]) : undefined,
        button: asking ? { label: "Open your requests", href: `${SITE_URL}/orders` } : { label: "Request a piece", href: `${SITE_URL}/request` },
      };
    }
    case "shopper_approved":
      return {
        label: "Your application",
        title: "You're in",
        subject: "You're approved as a shopper",
        lines: [
          "Congratulations. Sign in with the same email and password, then finish your short to-do list.",
        ],
        button: { label: "Set up your profile", href: `${SITE_URL}/shopper` },
      };
    case "shopper_declined":
      return {
        label: "Your application",
        title: "Not this time",
        subject: "Your shopper application",
        lines: ["Thank you for applying. We can't take you on right now.", "You can apply again in 30 days."],
        button: { label: "Open CouldItBeThis", href: SITE_URL },
      };
    case "chat_unread": {
      const count = Number(data.count) || 1;
      const many = count > 1;
      return {
        label: "Your messages",
        title: many ? "Unread messages" : "Unread message",
        subject: many ? `You have unread messages in ${count} chats` : `${who} is waiting for your reply`,
        lines: [many ? "You have messages you haven't opened yet in these chats." : `${who} sent you a message about ${item}, and you haven't opened it yet.`],
        rows: many ? list("items").map((x, i) => [String(i + 1), x]) : undefined,
        button: many ? { label: "Open your chats", href: `${SITE_URL}${side === "shopper" ? "/shopper/deals" : "/orders"}` } : chat,
        note: `Don't want these? Switch off ${side === "shopper" ? "Messages and deals" : "Shopper messages"} in your Profile. That stops the alerts too.`,
      };
    }
    case "team_unread": {
      const count = Number(data.count) || 1;
      const many = count > 1;
      return {
        label: "Admin",
        title: many ? "Messages waiting" : "Message waiting",
        subject: many ? `${count} people are waiting for an answer` : "Someone is waiting for an answer",
        lines: [many ? "Nobody has answered these yet." : "Nobody has answered this yet.", "Reply, or tap Done in the chat, and these emails stop."],
        rows: list("items").map((x, i) => [String(i + 1), x]),
        button: { label: "Open Messages", href: `${SITE_URL}/login?next=${encodeURIComponent("/admin/messages")}` },
      };
    }
    case "admin_stuck":
      return {
        label: "Admin",
        title: "Deal not moving",
        subject: `Not moving: ${item}`,
        lines: [`${item} has been at ${stage} for 7 days.`],
        rows: [
          ["Shopper", text("shopper")],
          ["Client", text("client")],
        ],
        button: { label: "Open the deal", href: `${SITE_URL}/login?next=${encodeURIComponent(`/admin/deals/${deal}`)}` },
      };
    default:
      return { label, title: "Update", subject: `Update: ${item}`, lines: [`There's an update on ${item}.`], button: chat };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const FONT = "font-family:Inter,Helvetica,Arial,sans-serif;";
const SOCIAL: [string, string, string][] = [
  ["instagram", "IG", "https://instagram.com/coulditbethis.com"],
  ["tiktok", "TT", "https://tiktok.com/@coulditbethis.com"],
  ["x", "X", "https://x.com/coulditbethis"],
  ["pinterest", "PIN", "https://pinterest.com/coulditbethis_com"],
];

export function writeEmail(job: EmailJob): { subject: string; text: string; html: string } {
  const w = words(job);
  const text = [...w.lines, ...(w.rows?.map(([k, v]) => `${k}: ${v}`) ?? []), `${w.button.label}: ${w.button.href}`, ...(w.note ? [w.note] : []), "CouldItBeThis"].join("\n\n");
  const p = (s: string) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#33384A;">${esc(s)}</p>`;
  // the chat address at the end of a note is a short link
  const note = w.note && esc(w.note).replace(/: (https?:\/\/\S+)$/, (_, u) => `. <a href="${u}" style="color:#0A1F5C;">Open the deal chat</a>`);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(w.title)}</title>
<style>
  @media (min-width: 600px) {
    .card { padding: 40px !important; }
    .btn { width: auto !important; }
    .title { font-size: 16px !important; }
  }
  a { color: #0A1F5C; }
</style>
</head>
<body bgcolor="#0A1F5C" style="margin:0;padding:0;background:#0A1F5C;-webkit-text-size-adjust:100%;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(w.lines[0])}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0A1F5C" style="background:#0A1F5C;"><tr><td align="center" style="padding:24px 12px 40px;">
    <!--[if mso]><table role="presentation" width="560" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
      <tr><td style="padding:8px 0 20px;"><a href="${SITE_URL}"><img src="${SITE_URL}/email-logo.png" width="220" alt="COULD IT BE THIS?" style="display:block;width:100%;max-width:220px;height:auto;border:0;color:#FFFFFF;font-family:Impact,'Arial Narrow Bold',Arial,sans-serif;font-size:14px;font-weight:700;letter-spacing:-0.5px;"></a></td></tr>
      <tr><td class="card" bgcolor="#FFFFFF" style="background:#FFFFFF;padding:28px 22px;${FONT}">
        <p style="margin:0 0 6px;font-size:11px;font-weight:600;color:#6B7390;">${esc(w.label)}</p>
        <h1 class="title" style="margin:0 0 10px;${FONT}font-weight:700;font-size:15px;line-height:1.2;letter-spacing:0.3px;color:#0A1F5C;text-transform:uppercase;">${esc(w.title)}</h1>
        ${w.lines.map(p).join("\n        ")}
        ${
          w.rows?.length
            ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 0;border-top:1px solid #E4E7EE;">${w.rows
                .map(
                  ([k, v]) =>
                    `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #E4E7EE;font-size:11px;color:#6B7390;white-space:nowrap;vertical-align:top;">${esc(k)}</td><td width="100%" style="padding:9px 0;border-bottom:1px solid #E4E7EE;font-size:12px;font-weight:600;color:#0A1F5C;word-break:break-word;">${esc(v)}</td></tr>`,
                )
                .join("")}</table>`
            : ""
        }
        <table role="presentation" class="btn" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;"><tr><td align="center" bgcolor="#0A1F5C" style="background:#0A1F5C;">
          <a href="${esc(w.button.href)}" style="display:block;padding:11px 22px;${FONT}font-size:12px;font-weight:600;color:#FFFFFF;text-decoration:none;">${esc(w.button.label)} &rsaquo;</a>
        </td></tr></table>
        ${note ? `<p style="margin:26px 0 0;padding-top:18px;border-top:1px solid #E4E7EE;font-size:11px;line-height:1.55;color:#7A8094;">${note}</p>` : ""}
      </td></tr>
      <tr><td style="padding:28px 4px 0;${FONT}">
        <p style="margin:0;font-size:12px;font-weight:600;color:#FFFFFF;">You name the <span style="color:#A7AEBB;">SWAG</span>, we find it.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0;"><tr>${SOCIAL.map(
          ([name, alt, href]) =>
            `<td style="padding-right:12px;"><a href="${href}"><img src="${SITE_URL}/email/${name}.png" width="24" height="24" alt="${alt}" style="display:block;width:24px;height:24px;border:0;color:#A7AEBB;font-family:Arial,sans-serif;font-size:9px;font-weight:700;line-height:24px;text-align:center;"></a></td>`,
        ).join("")}</tr></table>
        <p style="margin:16px 0 0;font-size:11px;line-height:1.7;color:#A7AEBB;">CouldItBeThis &middot; <a href="${SITE_URL}" style="color:#A7AEBB;">coulditbethis.com</a> &middot; <a href="mailto:hello@coulditbethis.com" style="color:#A7AEBB;">hello@coulditbethis.com</a><br>Sent because of ${job.side === "admin" ? "your admin account" : w.label.toLowerCase()}.</p>
      </td></tr>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table>
</body>
</html>`;
  return { subject: w.subject, text, html };
}
