// After a step that moves money (a cancel, a finish, a receipt approved): send
// it now. If this doesn't arrive, the database asks again within 10 minutes.
export function tidyMoney() {
  return fetch("/api/pay/tidy", { method: "POST", keepalive: true }).catch(() => null);
}
