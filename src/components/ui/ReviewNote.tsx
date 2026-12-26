import Link from "next/link";

// Why a request waits for our team, in the client's words. It never says which
// word it was, so nobody learns how to get around the check.
export function ReviewNote() {
  return (
    <>
      Some words, here or in an earlier version, can mean{" "}
      <Link href="/faq" className="underline underline-offset-2">
        something we don&apos;t source
      </Link>
      . If that&apos;s a mistake, edit it. Or wait for our team, usually within 24 hours.
    </>
  );
}
