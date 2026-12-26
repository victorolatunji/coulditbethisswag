import type { Metadata } from "next";
import Link from "next/link";
import { getWords, type WordLevel } from "@/lib/admin-checks";
import { AdminPage, Title } from "../../shared";
import { Words } from "./Words";

export const metadata: Metadata = { title: "Word list" };

const LEVELS: { id: WordLevel; label: string; says: string }[] = [
  { id: "check", label: "Check", says: "Waits for our team. Clothes, art and merch go straight through." },
  { id: "stop", label: "Stop", says: "Not sent, unless the name says it's clothes, art or merch." },
  { id: "copy", label: "Fakes", says: "Asks for a copy. Not sent." },
  { id: "fine", label: "Fine", says: "Never a problem, even with a word from the other lists in it." },
];

// The words behind the check on every new request
export default function Page({ searchParams }: PageProps<"/admin/reviews/words">) {
  return (
    <AdminPage>
      <Link href="/admin/reviews" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Reviews
      </Link>
      <List searchParams={searchParams} />
    </AdminPage>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/reviews/words">["searchParams"] }) {
  const sp = await searchParams;
  const level = LEVELS.find((l) => l.id === sp.list) ?? LEVELS[0];
  const words = await getWords();
  return (
    <>
      <div className="mt-3">
        <Title>Word list</Title>
      </div>
      <nav className="mt-4 grid grid-cols-4 border border-line">
        {LEVELS.map((l) => (
          <Link
            key={l.id}
            href={`/admin/reviews/words?list=${l.id}`}
            aria-current={l.id === level.id ? "page" : undefined}
            className={`flex h-8 items-center justify-center text-[11px] font-semibold ${l.id === level.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {l.label} ({words.filter((w) => w.level === l.id).length})
          </Link>
        ))}
      </nav>
      <p className="mt-3 text-[11px] text-text">{level.says}</p>
      <Words key={level.id} level={level.id} words={words.filter((w) => w.level === level.id).map((w) => w.phrase)} />
    </>
  );
}
