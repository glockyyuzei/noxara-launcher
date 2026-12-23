import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Footprints, RefreshCw } from "lucide-react";
import type { Wardrobe, WardrobeChange, WardrobeItem } from "@shared/types/ipc";
import { createShowcase, type Showcase, type Side } from "../components/wardrobe/stage";
import { NoxaraLogin } from "../components/NoxaraAccountCard";
import { PageHeader } from "../components/PageHeader";
import { Presence } from "../components/Presence";
import { use3dEnabled } from "../lib/use3dEnabled";
import { useAccountStore } from "../stores/useAccountStore";
import { useNoxaraStore } from "../stores/useNoxaraStore";
import { toast } from "../stores/useToastStore";

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const astrals = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "Astral" : "Astrals"}`;
const picture = (address: string) => window.noxara.sitePicture(address);

/** The cloak as a flat picture, for when 3D is off or not possible. */
function Flat({ address }: { address: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let live = true; void picture(address).then((p) => { if (live) setSrc(p); }, () => undefined); return () => { live = false; }; }, [address]);
  return <span className="yz-cloak-flat" style={src ? { backgroundImage: `url("${src}")` } : undefined} />;
}

/** Your player in 3D with the cloak on, and every cloak next to it. One click puts it on. */
export default function WardrobePage() {
  const navigate = useNavigate();
  const player = useAccountStore((s) => s.accounts.find((a) => a.isActive) ?? null);
  const site = useNoxaraStore((s) => s.account), setSite = useNoxaraStore((s) => s.set);
  const wants3d = use3dEnabled();
  const [no3d, setNo3d] = useState(false), solid = wants3d && !no3d;
  const [data, setData] = useState<Wardrobe | null>(null), [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState<string | null>(null), [busy, setBusy] = useState(false), [connecting, setConnecting] = useState(false);
  const [side, setSide] = useState<Side>("back"), [walking, setWalking] = useState(false);
  const [show, setShow] = useState<Showcase | null>(null);
  const stage = useRef<HTMLDivElement>(null), tiles = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setError(null);
    try { const w = await window.noxara.getWardrobe(); setData(w); if (w.account) setSite(w.account); }
    catch (e) { setError(message(e)); }
  }, [setSite]);
  // Connecting or disconnecting an account changes what belongs to the player.
  const who = site?.name ?? null;
  useEffect(() => { void load(); }, [load, who]);

  useEffect(() => {
    if (!solid || !stage.current) return;
    let s: Showcase;
    try { s = createShowcase(stage.current, picture); } catch { setNo3d(true); return; }
    s.show(true); setShow(s);
    return () => { setShow(null); s.dispose(); };
  }, [solid]);

  const playerId = player?.id;
  useEffect(() => {
    if (!show) return;
    let live = true;
    if (!playerId) show.skin(null, "classic");
    else void window.noxara.getAccountSkinTexture(playerId).then((t) => { if (live) show.skin(t?.dataUrl ?? null, t?.model ?? "classic"); }, () => { if (live) show.skin(null, "classic"); });
    return () => { live = false; };
  }, [show, playerId]);

  const items = useMemo(() => data?.items ?? [], [data?.items]);
  const worn = items.find((i) => data?.worn.includes(i.id)) ?? null;
  const picked = items.find((i) => i.id === tried) ?? worn ?? items[0] ?? null;
  const owns = picked !== null && !!data?.owned.includes(picked.id), wears = picked !== null && picked.id === worn?.id;
  const account = data?.account ?? null, short = picked && account ? picked.price - account.astrals : 0;

  useEffect(() => { show?.wear(picked); }, [show, picked]);
  useEffect(() => { show?.tiles(items, (id) => tiles.current?.querySelector<HTMLCanvasElement>(`[data-cloak="${id}"] canvas`) ?? null); }, [show, items]);
  useEffect(() => { show?.walk(walking); }, [show, walking]);

  const look = (next: Side) => { setSide(next); show?.face(next); };
  const pick = (item: WardrobeItem) => { setTried(item.id); look("back"); };
  async function change(work: () => Promise<WardrobeChange>, done: string, failed: string) {
    if (busy) return;
    setBusy(true);
    try {
      const now = await work();
      setData((d) => (d ? { ...d, ...now } : d));
      if (now.account) setSite(now.account);
      toast.success(done, "It shows in Noxara Client, also in a game that is running");
    } catch (e) { toast.error(failed, message(e)); } finally { setBusy(false); }
  }
  const act = (item: WardrobeItem) => {
    setTried(item.id);
    if (!owns) return change(() => window.noxara.buyCloak(item.id), `${item.name} is yours`, `Couldn't get ${item.name}`);
    return change(() => window.noxara.wearCloak(item.id, !wears), wears ? `${item.name} is off` : `You wear ${item.name}`, "Couldn't change your cloak");
  };
  /** A double click on a cloak you own puts it on right away. */
  const quick = (item: WardrobeItem) => { if (data?.owned.includes(item.id) && item.id !== worn?.id) void change(() => window.noxara.wearCloak(item.id, true), `You wear ${item.name}`, "Couldn't change your cloak"); };
  const state = (i: WardrobeItem) => (i.id === worn?.id ? "Wearing" : data?.owned.includes(i.id) ? "Yours" : astrals(i.price));

  return (
    <div className="yz-page">
      <PageHeader title="Wardrobe" subtitle="Try a cloak on and wear it in game"
        actions={account ? <span className="yz-balance"><b>{account.astrals.toLocaleString("en-US")}</b> {account.astrals === 1 ? "Astral" : "Astrals"}</span> : undefined} />
      <div className="yz-wardrobe">
        <section className="yz-card yz-showcase" aria-label="Your player">
          {solid ? <div ref={stage} className="yz-showcase-stage" role="img" aria-label={`${player?.username ?? "Your player"}${picked ? ` with the cloak ${picked.name}` : ""}. Drag to turn.`} />
            : picked && <div className="yz-showcase-flat"><Flat address={picked.picture} /></div>}
          <div className="yz-showcase-top">
            <div className="min-w-0"><b className="block truncate text-sm">{player?.username ?? "Your player"}</b><span className="block truncate text-xs text-noxara-muted">{worn ? `Wearing ${worn.name}` : "No cloak on"}</span></div>
          </div>
          {solid && <div className="yz-showcase-tools" role="group" aria-label="View">
            <button aria-pressed={side === "back"} onClick={() => look("back")}>Back</button>
            <button aria-pressed={side === "front"} onClick={() => look("front")}>Front</button>
            <button aria-pressed={walking} onClick={() => setWalking(!walking)}><Footprints size={14} /> Walk</button>
          </div>}
        </section>

        <section className="yz-wardrobe-side" aria-label="Cloaks">
          {error ? (
            <div className="yz-card p-5"><h2 className="text-sm font-semibold">The wardrobe didn't open</h2><p className="mt-1 text-xs text-noxara-subtle">{error}</p><button onClick={() => void load()} className="yz-btn-secondary mt-4"><RefreshCw size={15} /> Try again</button></div>
          ) : !data ? (
            <div className="yz-cloaks" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="yz-cloak" data-empty />)}</div>
          ) : (
            <>
              <div className="yz-cloaks" ref={tiles} role="group" aria-label="Choose a cloak">
                {items.map((i) => (
                  <button key={i.id} data-cloak={i.id} className="yz-cloak yz-focus-ring" aria-pressed={i.id === picked?.id} data-worn={i.id === worn?.id || undefined} onClick={() => pick(i)} onDoubleClick={() => quick(i)}>
                    {solid ? <canvas aria-hidden="true" /> : <Flat address={i.picture} />}
                    <b>{i.name}</b><small>{state(i)}</small>
                  </button>
                ))}
              </div>
              {!items.length && <p className="text-sm text-noxara-muted">No cloaks yet. New ones are on the way.</p>}

              {picked && <div className="yz-card p-5">
                <h2 className="text-base font-semibold">{picked.name}</h2>
                {picked.about && <p className="mt-1 text-sm text-noxara-subtle">{picked.about}</p>}
                {account ? (
                  <button className={`mt-4 w-full justify-center ${wears ? "yz-btn-secondary" : "yz-btn-primary"}`} disabled={busy || (!owns && short > 0)} onClick={() => void act(picked)}>
                    {busy ? "One moment" : owns ? (wears ? "Take off" : "Wear") : short > 0 ? `You need ${astrals(short)} more` : `Get for ${astrals(picked.price)}`}
                  </button>
                ) : (
                  <button className="yz-btn-primary mt-4 w-full justify-center" onClick={() => setConnecting(true)}>Connect your Noxara account</button>
                )}
                <p className="mt-3 text-xs text-noxara-muted">
                  {data.problem ?? (!account ? "Your cloaks and Astrals are saved on your Noxara account."
                    : !account.canClaim ? "Confirm your email on the website to collect Astrals."
                    : `You get ${astrals(account.today)} a day for opening Noxara.`)}
                </p>
              </div>}

              {data.soon.length > 0 && <div>
                <h2 className="yz-label">Coming soon</h2>
                <ul className="yz-soon">{data.soon.map((s) => <li key={s.name}>{s.name}<small>{s.slot}</small></li>)}</ul>
              </div>}
              <div className="flex flex-wrap gap-2">
                <button className="yz-btn-ghost" onClick={() => navigate("/skins")}>Change skin</button>
                {account && <button className="yz-btn-ghost" onClick={() => void window.noxara.openNoxaraWebsite().catch((e) => toast.error("Couldn't open the website", message(e)))}><ExternalLink size={15} /> Open on the website</button>}
              </div>
            </>
          )}
        </section>
      </div>
      <Presence open={connecting}><NoxaraLogin onClose={() => setConnecting(false)} /></Presence>
    </div>
  );
}
