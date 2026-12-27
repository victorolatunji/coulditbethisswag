import type { Metadata } from "next";
import Link from "next/link";
import { getAccounts, getApplications } from "@/lib/admin";
import { getActiveStrikes, getClientStrikes, type ActiveStrike } from "@/lib/admin-checks";
import { GiveStrike } from "../reports/GiveStrike";
import { RemoveStrike } from "../reports/StrikeDecision";
import { AdminPage, Badge, day, Empty, More, Title } from "../shared";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";
import { ApplicationButtons, MakeShopper, VetButton, VetRequest } from "./AccountActions";

export const metadata: Metadata = { title: "Accounts" };

const TABS = [
  { id: "shoppers", label: "Shoppers" },
  { id: "apply", label: "Applications" },
  { id: "vet", label: "To vet" },
  { id: "clients", label: "Clients" },
] as const;

export default function Page({ searchParams }: PageProps<"/admin/accounts">) {
  return (
    <AdminPage>
      <Accounts searchParams={searchParams} />
    </AdminPage>
  );
}

async function Accounts({ searchParams }: { searchParams: PageProps<"/admin/accounts">["searchParams"] }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const [{ shoppers, clients }, applications, clientStrikes, strikesOf] = await Promise.all([getAccounts(), getApplications(), getClientStrikes(), getActiveStrikes()]);
  const toVet = shoppers.filter((s) => s.applied && !s.vetted);
  const counts = { shoppers: shoppers.length, apply: applications.length, vet: toVet.length, clients: clients.length };
  const list = tab.id === "vet" ? toVet : shoppers;

  return (
    <>
      <Title>Accounts</Title>
      <nav className="mt-4 grid grid-cols-[repeat(4,auto)] border border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "shoppers" ? "/admin/accounts" : `/admin/accounts?tab=${t.id}`}
            aria-current={t.id === tab.id ? "page" : undefined}
            className={`flex h-8 items-center justify-center whitespace-nowrap px-1 text-[11px] font-semibold md:text-[11px] ${t.id === tab.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {t.label} ({counts[t.id]})
          </Link>
        ))}
      </nav>

      {tab.id === "apply" ? (
        applications.length ? (
          <More
            items={applications}
            shown={20}
            render={(items) => (
              <ul className="mt-3 space-y-2">
                {items.map((a) => (
                  <li key={a.id} className="bg-card p-3.5 text-card-text">
                    <b className="block truncate text-[12px]">{a.name}</b>
                    <small className="block pt-0.5 text-[11px] text-card-muted">
                      {a.city} · {a.worlds.join(", ")} · {day(a.at)}
                    </small>
                    <dl className="mt-2 space-y-1.5 text-[11px]">
                      <div>
                        <dt className="text-[10px] uppercase text-card-muted">Sources</dt>
                        <dd className="whitespace-pre-line break-words">{a.sources}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase text-card-muted">Experience</dt>
                        <dd className="whitespace-pre-line break-words">{a.experience}</dd>
                      </div>
                    </dl>
                    {a.link && (
                      <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block truncate text-[11px] text-card-heading underline underline-offset-2">
                        {a.link}
                      </a>
                    )}
                    <ApplicationButtons id={a.id} name={a.name} />
                  </li>
                ))}
              </ul>
            )}
          />
        ) : (
          <Empty text="No applications." />
        )
      ) : tab.id === "clients" ? (
        clients.length ? (
          <More
            items={clients}
            shown={20}
            render={(items) => (
              <ul className="mt-3 space-y-2">
                {items.map((c) => (
                  <li key={c.id} className="bg-card p-3.5 text-card-text">
                    <div className="flex items-center gap-3">
                      <ShopperAvatar shopper={c} size={40} className="bg-card-accent text-card-accent-text" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <b className="truncate text-[12px]">{c.name}</b>
                          <StrikeBadge {...clientStrikes.get(c.id)} />
                        </span>
                        <small className="block truncate pt-0.5 text-[11px] text-card-muted">{c.city && `${c.city} · `}joined {day(c.since)}</small>
                      </span>
                    </div>
                    <StrikeRows strikes={strikesOf("client", c.id)} who={c.name} />
                    <div className="flex flex-wrap gap-x-2">
                      <MakeShopper id={c.id} name={c.name} city={c.city} />
                      {!clientStrikes.get(c.id)?.suspended && (
                        <div className="mt-2.5 has-[input]:w-full">
                          <GiveStrike userId={c.id} side="client" who={c.name} />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          />
        ) : (
          <Empty text="No clients yet." />
        )
      ) : list.length ? (
        <More
          items={list}
          shown={20}
          render={(items) => (
            <ul className="mt-3 space-y-2">
              {items.map((s) => (
                <li key={s.id} className="bg-card p-3.5 text-card-text">
                  <div className="flex items-center justify-between gap-3">
                  <ShopperAvatar shopper={s} size={40} className="bg-card-accent text-card-accent-text" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <b className="truncate text-[12px]">{s.name}</b>
                      {s.vetted ? <VettedBadge /> : <NewBadge />}
                      {s.flagged && <Badge strong>Fake</Badge>}
                      <StrikeBadge strikes={s.strikes} suspended={s.suspended} />
                    </span>
                    <small className="block truncate pt-0.5 text-[11px] text-card-muted">
                      @{s.handle} · {s.city} · {s.rating !== null ? `★ ${s.rating.toFixed(1)}` : "New"} · {s.finds} finds
                      {s.cantGet ? ` · ${s.cantGet} can't get` : ""}
                    </small>
                  </span>
                  {tab.id === "vet" ? <VetRequest id={s.id} /> : !s.suspended && <VetButton id={s.id} vetted={s.vetted} />}
                  </div>
                  <StrikeRows strikes={strikesOf("shopper", s.id)} who={s.name} />
                  {tab.id === "shoppers" && !s.suspended && (
                    <div className="mt-2.5">
                      <GiveStrike userId={s.id} side="shopper" who={s.name} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        />
      ) : (
        <Empty text={tab.id === "vet" ? "No requests." : "No shoppers yet."} />
      )}
    </>
  );
}

// each strike that counts now, with a way to take it off
function StrikeRows({ strikes, who }: { strikes: ActiveStrike[]; who: string }) {
  if (!strikes.length) return null;
  return (
    <ul className="mt-2.5 space-y-2">
      {strikes.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 border-l-2 border-card-down pl-2.5">
          <span className="min-w-0 text-[11px]">
            <span className="line-clamp-2 [overflow-wrap:anywhere]">&ldquo;{s.reason}&rdquo;</span>
            <small className="block text-[11px] text-card-muted">
              {day(s.at)}
              {s.appealed && " · appealed"}
            </small>
          </span>
          {s.appealed ? (
            <Link href="/admin/reports?tab=strikes" className="flex-none text-[11px] font-semibold text-card-heading underline underline-offset-2">
              Answer appeal
            </Link>
          ) : (
            <RemoveStrike id={s.id} who={who} />
          )}
        </li>
      ))}
    </ul>
  );
}

function StrikeBadge({ strikes = 0, suspended = false }: { strikes?: number; suspended?: boolean }) {
  if (suspended) return <Badge strong>Suspended</Badge>;
  return strikes > 0 ? (
    <Badge strong>
      {strikes} strike{strikes > 1 ? "s" : ""}
    </Badge>
  ) : null;
}
