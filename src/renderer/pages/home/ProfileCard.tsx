import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MoreHorizontal, Flag, Pencil, UserRound } from "lucide-react";
import type { AccountSkinTexture } from "@shared/types/ipc";
import { useAccountStore } from "../../stores/useAccountStore";
import { useLaunchStore } from "../../stores/useLaunchStore";
import { AccountAvatar } from "../../components/AccountAvatar";
import { use3dEnabled } from "../../lib/use3dEnabled";

// Reuse the existing three.js skin renderer instead of adding a second implementation.
const SkinViewer = lazy(() =>
  import("../../components/skin-viewer/SkinViewer").then((module) => ({ default: module.SkinViewer }))
);

export function ProfileCard() {
  const account = useAccountStore((s) => s.accounts.find((a) => a.isActive) ?? null);
  const playing = useLaunchStore((s) => s.runningInstanceIds.size > 0);
  const threeD = use3dEnabled();
  const [texture, setTexture] = useState<AccountSkinTexture | null>(null);
  const [textureAccountId, setTextureAccountId] = useState<string | null>(null);
  const [textureError, setTextureError] = useState(false);
  const accountId = account?.id ?? null;

  useEffect(() => {
    setTextureError(false);
    if (!accountId) {
      setTexture(null);
      return;
    }
    let cancelled = false;
    window.noxara
      .getAccountSkinTexture(accountId)
      .then((result) => {
        if (!cancelled) {
          setTexture(result);
          setTextureAccountId(accountId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTexture(null);
          setTextureError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  return (
    <section className="yz-panel" aria-labelledby="yz-profile-heading">
      <header className="yz-panel-head">
        <h2 id="yz-profile-heading" className="yz-label">Player Profile</h2>
        <Link
          to="/accounts"
          aria-label="Manage accounts"
          className="grid h-8 w-8 place-items-center rounded-full text-noxara-muted hover:bg-noxara-elevated hover:text-noxara-text yz-focus-ring"
        >
          <MoreHorizontal size={16} />
        </Link>
      </header>

      {!account ? (
        <>
          <div className="yz-profile-stage flex flex-col items-center justify-center gap-3">
            <span className="grid h-16 w-16 place-items-center rounded-full border border-noxara-border bg-noxara-void/60 text-noxara-muted">
              <UserRound size={26} />
            </span>
            <p className="max-w-[15rem] text-center text-xs text-noxara-muted">
              Add an account to see your skin and launch with your own profile.
            </p>
          </div>
          <div className="p-4">
            <Link to="/accounts" className="yz-btn-primary w-full">
              Add account
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="yz-profile-stage">
            <div className="yz-profile-platform" aria-hidden="true" />
            {threeD && texture && textureAccountId === accountId ? (
              <Suspense
                fallback={
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-noxara-border border-t-noxara-mint" />
                  </div>
                }
              >
                <SkinViewer
                  dataUrl={texture.dataUrl}
                  model={texture.model}
                  animationEnabled={!playing}
                  animationType="idle"
                  cameraDistance={66}
                  className="relative z-10"
                />
              </Suspense>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <AccountAvatar account={account} size={92} />
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-2 px-4 pb-4 pt-4 text-center">
            <p className="yz-profile-name">{account.username}</p>
            {textureError && <p className="text-xs text-noxara-muted" role="status">Skin preview unavailable</p>}
            <p className="text-xs text-noxara-muted">
              {account.kind === "microsoft" ? "Microsoft account" : "Offline profile"}
            </p>
            <span className="yz-status-pill">
              <span className="yz-status-dot" aria-hidden="true" />
              {playing ? "Playing Minecraft" : "Ready to Play"}
            </span>
            <div className="mt-1 grid w-full grid-cols-2 gap-2">
              <Link to="/skins" className="yz-btn-secondary"><Pencil size={14} /> Skin</Link>
              <Link to="/wardrobe" className="yz-btn-secondary"><Flag size={14} className="shrink-0" /> Wardrobe</Link>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
