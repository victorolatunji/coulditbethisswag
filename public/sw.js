// Shows phone notifications, also with the app closed. It does nothing else:
// no saved pages, so the app is always fresh.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => e.waitUntil(show(e.data)));

async function show(data) {
  let message = {};
  try {
    message = data.json();
  } catch {}
  const n = message.notification || {};
  const side = (n.data && n.data.side) || "client"; // the app clears seen ones by side
  const url = n.navigate || (side === "shopper" ? "/shopper" : "/");
  // not waited for: iPhones can leave this one hanging, and the alert must show
  if (message.app_badge && self.navigator.setAppBadge) self.navigator.setAppBadge(Number(message.app_badge) || 0).catch(() => {});

  // Always show it: app open, minimized or closed. The one exception is that
  // exact chat on screen right now. Android only: iPhones stop notifications
  // for apps that don't show each one (the app clears it straight away there).
  if (/Android/.test(self.navigator.userAgent)) {
    const pages = await self.clients.matchAll({ type: "window" });
    const path = new URL(url, self.location.origin).pathname;
    if ((side === "own" || /\/(chats|cases)\//.test(path)) && pages.some((p) => p.focused && p.visibilityState === "visible" && new URL(p.url).pathname === path)) return;
  }
  await self.registration.showNotification(n.title || "CouldItBeThis", {
    body: n.body || "",
    tag: n.tag,
    renotify: Boolean(n.tag),
    icon: n.icon || (side === "shopper" ? "/icons/silver-white-192" : "/icons/silver-blue-192"),
    badge: "/icons/badge",
    image: n.image,
    data: { url, side },
  });
}

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin);
  e.waitUntil(open(url, e.notification.data && e.notification.data.side === "own"));
});

// the app is open on that side already: use it. Otherwise open it.
// `own`: a side with its own part of the address.
async function open(url, own) {
  const side = (path) => (own ? path.split("/")[1] : /^\/shopper(\/|$)/.test(path));
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const page = pages.find((p) => side(new URL(p.url).pathname) === side(url.pathname));
  if (page) {
    try {
      await page.focus();
      await page.navigate(url.href);
      return;
    } catch {}
  }
  await self.clients.openWindow(url.href);
}
