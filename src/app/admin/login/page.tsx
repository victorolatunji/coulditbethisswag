import { redirect } from "next/navigation";

// The old sign in page. Admins sign in on the normal one now; an old
// bookmark still ends up in the right place.
export default function Page() {
  redirect("/admin");
}
