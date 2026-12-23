import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ImagePlus, Lock, Plus, RefreshCw, Search } from "lucide-react";
import type { AdminDoor, AdminRole } from "@shared/types/ipc";
import { PageHeader } from "../components/PageHeader";
import { SectionTitle, StatRow } from "../components/PageParts";
import { makeCloak, type Made } from "../lib/cloakPicture";
import { toast } from "../stores/useToastStore";
import { useNoxaraStore } from "../stores/useNoxaraStore";

/* What the website sends. The same as lib/admin.ts there. */
interface Overview {
  online: { web: number; launcher: number; playing: number };
  accounts: number; microsoft: number; banned: number; activeToday: number;
  astrals: { given: number; spent: number; held: number };
  owned: Array<{ id: string; name: string; n: number }>;
  downloads: Array<{ version: string; n: number }>;
  days: Array<{ day: string; accounts: number; active: number; web: number; launcher: number; peak: number; astrals: number }>;
}
interface Row { id: string; name: string; email: string | null; minecraft: string | null; astrals: number; streak: number; banned: boolean; created: string; seen: string | null }
interface Player extends Row { verified: boolean; reason: string | null; items: string[]; worn: string[]; devices: number; admin: boolean; log: Array<{ amount: number; reason: string; at: string }> }
interface Cloak { id: string; name: string; price: number; about: string; texture?: string; glow?: boolean; hidden: boolean; owners: number }
interface Mate { email: string; role: AdminRole; ready: boolean }
interface Line { id: string; email: string; action: string; target: string | null; detail: string | null; at: string }

const ROLE: Record<AdminRole, string> = { owner: "Owner", editor: "Can change", viewer: "Can only look" };
const PAGE = 25;
const num = (n: number) => n.toLocaleString("en-US");
const date = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Never");
const when = (d: string) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const get = <T,>(page: string, query: Record<string, string> = {}) => window.noxara.adminCall<T>(page, query);
const send = <T,>(page: string, body: object) => window.noxara.adminCall<T>(page, {}, body);
const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
/** Runs a change and says how it went. Returns null when it failed. */
async function attempt<T>(work: Promise<T>, done: string): Promise<T | null> {
  try { const r = await work; toast.success(done); return r; } catch (e) { toast.error("That did not work", message(e)); return null; }
}

export default function AdminPage() {
  const account = useNoxaraStore((s) => s.account), [door, setDoor] = useState<AdminDoor | null>(null);
  useEffect(() => { void window.noxara.adminDoor().then(setDoor, () => setDoor({ open: false, role: null })); }, [account?.name]);
  if (!account?.admin) return <div className="yz-page"><PageHeader title="Admin" subtitle="Only for the Noxara team." /><p className="yz-card p-5 text-sm text-noxara-muted">Connect a Noxara account that is in the team, on the Accounts page.</p></div>;
  if (!door) return null;
  return door.open && door.role ? <Panel role={door.role} onLock={() => { void window.noxara.closeAdmin(); setDoor({ open: false, role: null }); }} /> : <Locked name={account.name} onOpen={setDoor} />;
}

function Locked({ name, onOpen }: { name: string; onOpen: (d: AdminDoor) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const open = async (e: FormEvent<HTMLFormElement>) => {
    const form = e.currentTarget, { password } = values(e); setBusy(true); setError("");
    try { onOpen(await window.noxara.openAdmin(password)); } catch (err) { setError(message(err)); form.reset(); setBusy(false); }
  };
  return (
    <div className="yz-page">
      <PageHeader title="Admin" subtitle="Players, cloaks, Astrals and numbers." />
      <form onSubmit={open} className="yz-card mx-auto mt-10 w-full max-w-sm p-6">
        <Lock size={20} className="mb-4" />
        <h2 className="text-sm font-semibold">Type the password of {name}</h2>
        <p className="mb-4 mt-1 text-xs text-noxara-muted">The panel then stays open for 12 hours, or until you close the launcher. The password is not saved.</p>
        <input name="password" type="password" required maxLength={128} autoFocus autoComplete="off" aria-label="Password" className="yz-input w-full" />
        {error && <p role="alert" className="mt-3 text-xs text-noxara-error">{error}</p>}
        <button disabled={busy} className="yz-btn-primary mt-4 w-full">{busy ? "Checking" : "Open the panel"}</button>
      </form>
    </div>
  );
}

function Panel({ role, onLock }: { role: AdminRole; onLock: () => void }) {
  const tabs = ["Overview", "Players", "Cloaks", ...(role === "owner" ? ["Team"] : []), "History"], [tab, setTab] = useState("Overview"), edit = role !== "viewer";
  return (
    <div className="yz-page">
      <PageHeader title="Admin" subtitle={ROLE[role]} actions={<button onClick={onLock} className="yz-btn-secondary"><Lock size={14} /> Lock</button>} />
      <div className="mb-5 flex flex-wrap gap-3 border-b border-noxara-border pb-4" aria-label="Admin sections">
        {tabs.map((t) => <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className="yz-tab yz-btn-secondary">{t}</button>)}
      </div>
      {tab === "Overview" ? <Totals /> : tab === "Players" ? <Players edit={edit} /> : tab === "Cloaks" ? <Cloaks edit={edit} /> : tab === "Team" ? <Team /> : <History />}
    </div>
  );
}

/** Loads something, and again every few seconds when "every" is set. */
function useData<T>(page: string, every = 0) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState("");
  const load = useCallback(() => get<T>(page).then((d) => { setData(d); setError(""); }, (e) => setError(message(e))), [page]);
  useEffect(() => { void load(); if (!every) return; const t = setInterval(() => { if (!document.hidden) void load(); }, every * 1000); return () => clearInterval(t); }, [load, every]);
  return { data, setData, error, load };
}
const Wait = ({ error, retry }: { error: string; retry: () => void }) => error
  ? <div className="yz-card p-6 text-center"><p className="text-sm text-noxara-error">{error}</p><button onClick={retry} className="yz-btn-secondary mt-3 text-xs"><RefreshCw size={13} /> Try again</button></div>
  : <div className="yz-skeleton h-40 rounded-md" />;

const CHARTS = [["accounts", "New accounts"], ["active", "Accounts used"], ["peak", "Most online at once"], ["web", "Website visits"], ["launcher", "Launcher opened"], ["astrals", "Astrals collected"]] as const;
function Totals() {
  const { data: d, error, load } = useData<Overview>("overview", 20);
  if (!d) return <Wait error={error} retry={load} />;
  const loads = d.downloads.reduce((n, r) => n + r.n, 0);
  return (
    <div className="space-y-6">
      <StatRow stats={[
        { label: "Online now", value: num(d.online.web + d.online.launcher), hint: `${num(d.online.web)} website, ${num(d.online.launcher)} launcher, ${num(d.online.playing)} in game` },
        { label: "Accounts", value: num(d.accounts), hint: `${num(d.activeToday)} used today, ${num(d.microsoft)} with Minecraft${d.banned ? `, ${num(d.banned)} banned` : ""}` },
        { label: "Downloads", value: num(loads), hint: "Counted by GitHub" },
        { label: "Astrals held", value: num(d.astrals.held), hint: `${num(d.astrals.given)} given, ${num(d.astrals.spent)} spent` },
      ]} />
      <section>
        <SectionTitle title="Last 30 days" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{CHARTS.map(([k, t]) => <Bars key={k} title={t} total={k !== "peak"} days={d.days.map((r) => ({ day: r.day, n: r[k] }))} />)}</div>
      </section>
      <div className="grid gap-6 md:grid-cols-2">
        <Ranks title="Cloaks owned" rows={d.owned.map((o) => [o.name, o.n])} empty="Nobody owns a cloak yet" />
        <Ranks title="Downloads by version" rows={d.downloads.slice(0, 8).map((r) => [r.version, r.n])} empty="GitHub did not answer. Try again in a few minutes" />
      </div>
    </div>
  );
}
function Bars({ title, days, total }: { title: string; days: Array<{ day: string; n: number }>; total: boolean }) {
  const [on, setOn] = useState<number | null>(null), most = Math.max(1, ...days.map((d) => d.n)), all = total ? days.reduce((n, d) => n + d.n, 0) : Math.max(0, ...days.map((d) => d.n)), shown = on === null ? null : days[on];
  return (
    <figure className="yz-card p-4" onMouseLeave={() => setOn(null)}>
      <figcaption className="flex items-baseline justify-between gap-3 text-xs"><span className="text-noxara-muted">{shown ? date(`${shown.day}T12:00:00`) : title}</span><b className="text-sm tabular-nums">{num(shown ? shown.n : all)}</b></figcaption>
      <div className="mt-3 flex h-16 items-end gap-[2px]" role="img" aria-label={`${title}: ${num(all)} in 30 days`}>
        {days.map((d, i) => <span key={d.day} onMouseEnter={() => setOn(i)} className="flex h-full flex-1 items-end"><i className="block w-full rounded-t-[2px] bg-noxara-white" style={{ height: d.n ? `${Math.max(4, (d.n / most) * 100)}%` : "1px", opacity: d.n ? (on === null || on === i ? 0.9 : 0.45) : 0.25 }} /></span>)}
      </div>
    </figure>
  );
}
function Ranks({ title, rows, empty }: { title: string; rows: Array<[string, number]>; empty: string }) {
  const most = Math.max(1, ...rows.map((r) => r[1]));
  return <section><SectionTitle title={title} /><div className="yz-card space-y-3 p-4">{rows.length ? rows.map(([name, n]) => (
    <div key={name} className="text-xs"><div className="flex justify-between gap-3"><span className="truncate">{name}</span><span className="tabular-nums">{num(n)}</span></div><div className="mt-1.5 h-1 rounded bg-noxara-elevated"><div className="h-1 rounded bg-noxara-white" style={{ width: `${(n / most) * 100}%` }} /></div></div>
  )) : <p className="text-xs text-noxara-muted">{empty}</p>}</div></section>;
}

const Table = ({ head, children }: { head: string[]; children: ReactNode }) => <div className="yz-card overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b border-noxara-border text-noxara-muted">{head.map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}</tr></thead><tbody className="[&_td]:px-4 [&_td]:py-2.5 [&_tr+tr]:border-t [&_tr]:border-noxara-border">{children}</tbody></table></div>;

function Players({ edit }: { edit: boolean }) {
  const [q, setQ] = useState(""), [sort, setSort] = useState("new"), [only, setOnly] = useState(false), [page, setPage] = useState(0), [error, setError] = useState("");
  const [list, setList] = useState<{ rows: Row[]; total: number } | null>(null), [open, setOpen] = useState<Player | null>(null), [cloaks, setCloaks] = useState<Cloak[]>([]), round = useRef(0);
  useEffect(() => { void get<Cloak[]>("cosmetics").then(setCloaks, () => undefined); }, []);
  const load = useCallback(async () => {
    const mine = ++round.current;
    try { const d = await get<{ rows: Row[]; total: number }>("players", { q, sort, page: String(page), only: only ? "banned" : "" }); if (mine === round.current) { setList(d); setError(""); } } catch (e) { if (mine === round.current) setError(message(e)); }
  }, [q, sort, page, only]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  const show = (id: string) => get<Player>("player", { id }).then(setOpen, (e) => toast.error("Couldn't open this player", message(e)));
  if (open) return <Person player={open} cloaks={cloaks} edit={edit} onBack={() => { setOpen(null); void load(); }} onChange={setOpen} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-noxara-muted" /><input type="search" aria-label="Search players" placeholder={edit ? "Name, Minecraft name or email" : "Name or Minecraft name"} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} className="yz-input w-full !pl-9" /></label>
        <select aria-label="Order" value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} className="yz-select"><option value="new">Newest first</option><option value="seen">Last seen</option><option value="astrals">Most Astrals</option><option value="streak">Longest streak</option></select>
        <button aria-pressed={only} onClick={() => { setOnly(!only); setPage(0); }} className="yz-tab yz-btn-secondary">Only banned</button>
      </div>
      {!list ? <Wait error={error} retry={load} /> : <>
        <Table head={["Player", "Email", "Minecraft", "Astrals", "Streak", "Last seen"]}>{list.rows.map((r) => (
          <tr key={r.id} className="cursor-pointer hover:bg-noxara-elevated" onClick={() => show(r.id)}><td><button className="font-semibold yz-focus-ring" onClick={(e) => { e.stopPropagation(); void show(r.id); }}>{r.name}</button>{r.banned && <span className="ml-2 text-noxara-error">Banned</span>}</td><td className="text-noxara-muted">{r.email ?? "None"}</td><td className="text-noxara-muted">{r.minecraft ?? "Not linked"}</td><td className="tabular-nums">{num(r.astrals)}</td><td className="tabular-nums">{num(r.streak)}</td><td className="whitespace-nowrap text-noxara-muted">{date(r.seen)}</td></tr>))}</Table>
        {!list.rows.length && <p className="text-sm text-noxara-muted">{q || only ? "No player matches this" : "Nobody has an account yet"}</p>}
        {list.total > PAGE && <div className="flex items-center justify-center gap-4 text-xs text-noxara-muted"><button disabled={!page} onClick={() => setPage(page - 1)} className="yz-btn-secondary text-xs">Back</button><span>{page * PAGE + 1} to {Math.min(list.total, (page + 1) * PAGE)} of {num(list.total)}</span><button disabled={(page + 1) * PAGE >= list.total} onClick={() => setPage(page + 1)} className="yz-btn-secondary text-xs">Next</button></div>}
      </>}
    </div>
  );
}

function Person({ player: p, cloaks, edit, onBack, onChange }: { player: Player; cloaks: Cloak[]; edit: boolean; onBack: () => void; onChange: (p: Player) => void }) {
  const change = async (body: object, done: string) => { const next = await attempt(send<Player>("player", { id: p.id, ...body }), done); if (next) onChange(next); return !!next; };
  const form = (work: (v: Record<string, string>) => Promise<boolean>) => async (e: FormEvent<HTMLFormElement>) => { const f = e.currentTarget; if (await work(values(e))) f.reset(); };
  const name = (id: string) => cloaks.find((c) => c.id === id)?.name ?? id, rest = cloaks.filter((c) => !p.items.includes(c.id));
  const reason = (r: string) => (r === "daily" ? "Daily" : r.startsWith("item:") ? `Bought ${name(r.slice(5))}` : r.replace(/^admin: /, "Admin: "));
  return (
    <div className="space-y-5">
      <button onClick={onBack} className="yz-btn-ghost text-xs"><ArrowLeft size={14} /> All players</button>
      <div><h2 className="text-lg font-semibold">{p.name}</h2><p className="text-xs text-noxara-muted">{p.email ?? "No email"}{p.email && !p.verified && " (not confirmed)"}, Minecraft: {p.minecraft ?? "not linked"}. Joined {date(p.created)}, last seen {date(p.seen)}</p>{p.banned && <p className="mt-2 text-sm text-noxara-error">Banned: {p.reason}</p>}</div>
      <StatRow stats={[{ label: "Astrals", value: num(p.astrals) }, { label: "Days in a row", value: num(p.streak) }, { label: "Cloaks", value: p.items.length }, { label: "Devices", value: p.devices }]} />
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="yz-card space-y-4 p-5"><h3 className="yz-label">Cloaks</h3>
          {p.items.length ? <ul className="space-y-2 text-sm">{p.items.map((id) => <li key={id} className="flex items-center justify-between gap-3"><span>{name(id)} <small className="text-noxara-muted">{p.worn.includes(id) ? "Wearing" : ""}</small></span>{edit && cloaks.some((c) => c.id === id) && <button onClick={() => change({ do: "take", item: id }, `Took ${name(id)}`)} className="yz-btn-secondary px-2.5 py-1 text-xs">Take</button>}</li>)}</ul> : <p className="text-xs text-noxara-muted">None yet</p>}
          {edit && rest.length > 0 && <form className="flex gap-2" onSubmit={form((v) => change({ do: "give", item: v.item }, `Gave ${name(v.item)}`))}><select name="item" aria-label="Cloak" className="yz-select min-w-0 flex-1">{rest.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="yz-btn-primary">Give</button></form>}
        </section>
        <section className="yz-card space-y-4 p-5"><h3 className="yz-label">Astrals</h3>
          {edit && <form className="flex flex-wrap gap-2" onSubmit={form((v) => change({ do: "astrals", amount: Number(v.amount), reason: v.reason }, "Balance changed"))}><input name="amount" type="number" step={1} required placeholder="50 or -50" aria-label="Amount" className="yz-input w-28" /><input name="reason" required maxLength={200} placeholder="Reason" aria-label="Reason" className="yz-input min-w-0 flex-1" /><button className="yz-btn-primary">Save</button></form>}
          {p.log.length ? <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">{p.log.map((l, i) => <li key={i} className="flex gap-3"><b className="w-14 shrink-0 tabular-nums">{l.amount > 0 ? "+" : ""}{num(l.amount)}</b><span className="min-w-0 flex-1 truncate">{reason(l.reason)}</span><span className="text-noxara-muted">{date(l.at)}</span></li>)}</ul> : <p className="text-xs text-noxara-muted">Nothing yet</p>}
        </section>
        {edit && <section className="yz-card space-y-4 p-5 lg:col-span-2"><h3 className="yz-label">Name and access</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {p.email && <form className="flex gap-2" onSubmit={form((v) => change({ do: "rename", name: v.name }, "Renamed"))}><input name="name" required maxLength={16} placeholder="New name" aria-label="New name" autoComplete="off" spellCheck={false} className="yz-input min-w-0 flex-1" /><button className="yz-btn-secondary">Rename</button></form>}
            {p.banned ? <button onClick={() => change({ do: "unban" }, "Unbanned")} className="yz-btn-secondary justify-self-start">Unban</button> : !p.admin && <form className="flex gap-2" onSubmit={form((v) => change({ do: "ban", reason: v.reason }, "Banned"))}><input name="reason" required maxLength={200} placeholder="Reason for a ban" aria-label="Reason for a ban" className="yz-input min-w-0 flex-1" /><button className="yz-btn-danger">Ban</button></form>}
            <button onClick={() => change({ do: "signout" }, "Signed out everywhere")} className="yz-btn-secondary justify-self-start">Sign out everywhere</button>
          </div>
        </section>}
      </div>
    </div>
  );
}

/** Shows only the outside of a cloak picture, which is 10 x 16 of the 64 x 32 file. */
function Cloth({ picture, className }: { picture: string | null; className: string }) {
  return <span className={`block overflow-hidden rounded bg-noxara-black ${className}`} style={{ aspectRatio: "10 / 16", backgroundImage: picture ? `url("${picture}")` : undefined, backgroundSize: "640% 200%", backgroundPosition: `${(1 / 54) * 100}% ${(1 / 16) * 100}%` }} />;
}
function usePicture(address?: string) {
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => { let live = true; setPicture(null); if (address) void window.noxara.adminPicture(address).then((p) => { if (live) setPicture(p); }, () => undefined); return () => { live = false; }; }, [address]);
  return picture;
}
const CloakTile = ({ cloak: c, onOpen }: { cloak: Cloak; onOpen: () => void }) => (
  <button onClick={onOpen} className={`yz-card yz-tile p-3 text-left yz-focus-ring ${c.hidden ? "opacity-60" : ""}`}><Cloth picture={usePicture(c.texture)} className="w-full" /><b className="mt-3 block truncate text-sm">{c.name}</b><span className="text-xs text-noxara-muted">{num(c.price)} Astrals, {c.hidden ? "hidden" : `${c.owners} ${c.owners === 1 ? "owner" : "owners"}`}</span></button>
);

function Cloaks({ edit }: { edit: boolean }) {
  const { data, setData, error, load } = useData<Cloak[]>("cosmetics"), [open, setOpen] = useState<string | null>(null);
  if (!data) return <Wait error={error} retry={load} />;
  if (open) return <CloakEditor key={open} cloak={data.find((c) => c.id === open) ?? null} edit={edit} onBack={() => setOpen(null)} onChange={setData} />;
  return <>
    <SectionTitle title="Cloaks" note="They all share one model and move the same way. Only the picture is different." action={edit && <button onClick={() => setOpen("new")} className="yz-btn-primary"><Plus size={15} /> Add a cloak</button>} />
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">{data.map((c) => <CloakTile key={c.id} cloak={c} onOpen={() => setOpen(c.id)} />)}</div>
    {!data.length && <p className="text-sm text-noxara-muted">No cloaks yet</p>}
  </>;
}

function CloakEditor({ cloak: c, edit, onBack, onChange }: { cloak: Cloak | null; edit: boolean; onBack: () => void; onChange: (list: Cloak[]) => void }) {
  const old = usePicture(c?.texture), [made, setMade] = useState<Made | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  const take = async (f?: File) => { if (!f) return; setError(""); try { setMade(await makeCloak(f)); } catch (e) { setError(message(e)); } };
  const change = async (body: object, done: string, back = true) => { setBusy(true); const list = await attempt(send<Cloak[]>("cosmetics", body), done); setBusy(false); if (list) { onChange(list); if (back) onBack(); } };
  const save = (e: FormEvent<HTMLFormElement>) => {
    const v = values(e); if (!c && !made) { setError("Choose a picture first"); return; }
    void change({ ...(c ? { do: "edit", id: c.id } : { do: "add" }), name: v.name, about: v.about, price: Number(v.price), glow: v.glow === "on", ...(made ? { picture: made.base64 } : {}) }, c ? "Saved" : `${v.name.trim()} is in the wardrobe now`);
  };
  return (
    <div>
      <button onClick={onBack} className="yz-btn-ghost mb-4 text-xs"><ArrowLeft size={14} /> All cloaks</button>
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (edit) void take(e.dataTransfer.files[0]); }}>
          <Cloth picture={made?.url ?? old} className="w-full border border-noxara-border" />
          {edit && <button type="button" onClick={() => input.current?.click()} className="yz-btn-secondary mt-3 w-full"><ImagePlus size={15} /> {c || made ? "Change picture" : "Choose picture"}</button>}
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
          <p className="mt-2 text-xs text-noxara-muted">{made?.note || "PNG, JPG or WebP. Best is 640 x 1024. Minecraft cape files work too."}</p>
        </div>
        <form onSubmit={save} className="space-y-4">
          <h2 className="text-lg font-semibold">{c?.name ?? "New cloak"}</h2>
          <fieldset disabled={!edit || busy} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs text-noxara-muted">Name<input name="name" required maxLength={24} defaultValue={c?.name} autoComplete="off" className="yz-input mt-1 w-full" /></label><label className="block text-xs text-noxara-muted">Price in Astrals<input name="price" type="number" min={180} step={1} required defaultValue={c?.price ?? 200} className="yz-input mt-1 w-full" /></label></div>
            <label className="block text-xs text-noxara-muted">Short description<input name="about" maxLength={120} defaultValue={c?.about} autoComplete="off" className="yz-input mt-1 w-full" /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="glow" defaultChecked={c?.glow ?? true} className="accent-white" /> Bright parts glow</label>
          </fieldset>
          {error && <p role="alert" className="text-xs text-noxara-error">{error}</p>}
          {edit && <div className="flex flex-wrap gap-2">
            <button disabled={busy} className="yz-btn-primary">{c ? "Save changes" : "Add to the wardrobe"}</button>
            {c && <button type="button" disabled={busy} onClick={() => change({ do: c.hidden ? "show" : "hide", id: c.id }, c.hidden ? `${c.name} is for sale again` : `${c.name} is hidden`, false)} className="yz-btn-secondary">{c.hidden ? "Show in the wardrobe" : "Hide from the wardrobe"}</button>}
            {c && c.owners === 0 && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Delete ${c.name}? This can't be undone.`)) void change({ do: "delete", id: c.id }, `${c.name} was deleted`); }} className="yz-btn-danger">Delete</button>}
          </div>}
          {c && edit && <p className="text-xs text-noxara-muted">Players who own a hidden cloak keep it. Only a cloak that nobody owns can be deleted.</p>}
        </form>
      </div>
    </div>
  );
}

function Team() {
  const { data, setData, error, load } = useData<Mate[]>("team");
  if (!data) return <Wait error={error} retry={load} />;
  const set = async (email: string, role: AdminRole | null, done: string) => { const next = await attempt(send<Mate[]>("team", { email, role }), done); if (next) setData(next); return !!next; };
  return (
    <div className="max-w-2xl space-y-6">
      <section><SectionTitle title="Give someone access" note="They need a Noxara account with this email, and have to confirm the email." />
        <form className="flex flex-wrap gap-2" onSubmit={async (e) => { const f = e.currentTarget, v = values(e); if (await set(v.email, v.role as AdminRole, "Access given")) f.reset(); }}><input name="email" type="email" required placeholder="Email" aria-label="Email" autoComplete="off" className="yz-input min-w-[220px] flex-1" /><select name="role" aria-label="What this person can do" className="yz-select"><option value="viewer">Can only look</option><option value="editor">Can change</option></select><button className="yz-btn-primary">Give access</button></form>
      </section>
      <section><SectionTitle title="Who has access" /><div className="yz-card divide-y divide-noxara-border">{data.map((m) => (
        <div key={m.email} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"><div className="min-w-0"><p className="truncate">{m.email}</p><p className="text-xs text-noxara-muted">{ROLE[m.role]}{!m.ready && ". Waiting for an account with this email, confirmed"}</p></div>
          {m.role !== "owner" && <div className="flex gap-2"><button onClick={() => set(m.email, m.role === "viewer" ? "editor" : "viewer", "Access changed")} className="yz-btn-secondary text-xs">{m.role === "viewer" ? "Let change" : "Only look"}</button><button onClick={() => set(m.email, null, "Access removed")} className="yz-btn-danger text-xs">Remove</button></div>}</div>))}</div></section>
    </div>
  );
}

function History() {
  const { data, error, load } = useData<Line[]>("history");
  if (!data) return <Wait error={error} retry={load} />;
  if (!data.length) return <p className="text-sm text-noxara-muted">Nothing was changed yet. Every change an admin makes shows up here.</p>;
  return <Table head={["When", "Who", "What", "For", "Details"]}>{data.map((l) => <tr key={l.id}><td className="whitespace-nowrap text-noxara-muted">{when(l.at)}</td><td>{l.email}</td><td>{l.action}</td><td>{l.target}</td><td className="text-noxara-muted">{l.detail}</td></tr>)}</Table>;
}
