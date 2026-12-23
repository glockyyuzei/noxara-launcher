import { useEffect, useRef, useState } from "react";
import { ExternalLink, Link2, LogOut, RefreshCw } from "lucide-react";
import { useAccountStore } from "../stores/useAccountStore";
import { useNoxaraStore } from "../stores/useNoxaraStore";
import { toast } from "../stores/useToastStore";
import { BrandMark } from "./BrandMark";
import { ModalFrame } from "./ModalFrame";
import { Presence } from "./Presence";

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/** The website account on the Accounts page: connect it, see it, open it. */
export function NoxaraAccountCard() {
  const { account, loaded, error, load, set } = useNoxaraStore();
  const active = useAccountStore((s) => s.accounts.find((a) => a.isActive) ?? null);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);

  // The website may have changed since the launcher started.
  useEffect(() => { void load(); }, [load]);

  async function run(work: () => Promise<void>, failed: string) {
    setBusy(true);
    try { await work(); } catch (e) { toast.error(failed, message(e)); } finally { setBusy(false); }
  }

  return (
    <section>
      <div className="yz-card p-5">
        {account ? (
          <>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <BrandMark />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold">{account.name}</h2>
                  <p className="truncate text-xs text-noxara-muted">Noxara account{account.minecraft ? `, linked to ${account.minecraft}` : ""}</p>
                </div>
              </div>
              <dl className="flex gap-8 text-xs text-noxara-muted">
                <div><dt>Astrals</dt><dd className="text-lg font-semibold tabular-nums text-noxara-text">{account.astrals.toLocaleString("en-US")}</dd></div>
                <div><dt>Days in a row</dt><dd className="text-lg font-semibold tabular-nums text-noxara-text">{account.streak}</dd></div>
                <div><dt>Cosmetics</dt><dd className="text-lg font-semibold tabular-nums text-noxara-text">{account.owned}</dd></div>
              </dl>
            </div>
            <p className="mt-4 text-xs text-noxara-subtle">
              {!account.canClaim ? "Confirm your email on the website to collect Astrals." : `You get ${account.today} ${account.today === 1 ? "Astral" : "Astrals"} a day, and 1 more after every 10 days in a row.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => run(() => window.noxara.openNoxaraWebsite(), "Couldn't open the website")} className="yz-btn-primary"><ExternalLink size={15} /> Open wardrobe</button>
              {!account.minecraft && active?.kind === "microsoft" && (
                <button disabled={busy} onClick={() => run(async () => { set(await window.noxara.linkMinecraft()); toast.success("Minecraft linked", `${active.username} now shares its Astrals and cosmetics`); }, "Couldn't link Minecraft")} className="yz-btn-secondary"><Link2 size={15} /> Link {active.username}</button>
              )}
              <button disabled={busy} onClick={() => run(load, "Couldn't refresh")} className="yz-btn-ghost"><RefreshCw size={15} /> Refresh</button>
              <button disabled={busy} onClick={() => run(async () => { await window.noxara.disconnectNoxara(); set(null); toast.success("Disconnected", "Your Astrals and cosmetics stay on your account"); }, "Couldn't disconnect")} className="yz-btn-ghost"><LogOut size={15} /> Disconnect</button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <BrandMark />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">Noxara account</h2>
              <p className="mt-1 text-xs text-noxara-subtle">{error ?? "Use the account from the website here too. Your Astrals and cosmetics are the same in both."}</p>
            </div>
            {error ? <button onClick={() => void load()} className="yz-btn-secondary"><RefreshCw size={15} /> Try again</button>
              : <button disabled={!loaded} onClick={() => setConnecting(true)} className="yz-btn-primary">Connect</button>}
          </div>
        )}
      </div>
      <Presence open={connecting}>
        <NoxaraLogin onClose={() => setConnecting(false)} />
      </Presence>
    </section>
  );
}

function NoxaraLogin({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<{ id: string; code: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false), closed = useRef(false);

  function close() {
    closed.current = true;
    void window.noxara.cancelNoxaraLogin().catch(() => undefined);
    onClose();
  }

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in dev
    started.current = true;
    void (async () => {
      try {
        const login = await window.noxara.startNoxaraLogin();
        setInfo(login);
        const account = await window.noxara.completeNoxaraLogin(login.id);
        if (closed.current) return;
        useNoxaraStore.getState().set(account);
        await useAccountStore.getState().refresh();
        toast.success("Connected", `This launcher now uses ${account.name}`);
        closed.current = true;
        onClose();
      } catch (e) {
        if (!closed.current) setError(message(e));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ModalFrame label="Connect your Noxara account" onClose={close}>
      <div className="yz-card w-full max-w-sm p-6 text-center animate-modal-in">
        <h2 className="mb-4 text-sm font-semibold">Connect your Noxara account</h2>
        {error ? <p className="mb-4 text-sm text-noxara-error">{error}</p>
          : !info ? <p className="text-sm text-noxara-muted">Asking the website…</p> : (
            <>
              <p className="mb-3 text-xs text-noxara-muted">Log in or sign up on the website, then say yes to this code:</p>
              <div className="yz-input mb-3 select-all py-3 text-center text-lg">{info.code}</div>
              <button onClick={() => window.noxara.openNoxaraLogin(info.id).catch((e) => setError(message(e)))} className="yz-btn-primary mb-4 w-full"><ExternalLink size={15} /> Open the website</button>
              <p className="flex items-center justify-center gap-2 text-xs text-noxara-muted"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-noxara-warning" /> Waiting for you to say yes…</p>
            </>
          )}
        <button onClick={close} className={error ? "yz-btn-secondary w-full" : "yz-btn-ghost mt-4 w-full text-xs"}>{error ? "Close" : "Cancel"}</button>
      </div>
    </ModalFrame>
  );
}
