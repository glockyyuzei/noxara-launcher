import { useEffect, lazy, Suspense, useState, useRef } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { TitleBar } from "./layouts/TitleBar";
import { Sidebar } from "./layouts/Sidebar";
import { ToastContainer } from "./components/ToastContainer";
import { ActivityOverlay } from "./components/ActivityOverlay";
import { CommandPalette } from "./components/CommandPalette";
import { PointerLight } from "./components/PointerLight";
import { useLaunchStore } from "./stores/useLaunchStore";
import { useAccountStore } from "./stores/useAccountStore";
import { useActivityStore } from "./stores/useActivityStore";
import { analyzeCrash } from "./lib/crashAnalysis";
import { applyAppearance } from "./lib/appearance";
import { toast } from "./stores/useToastStore";
import HomePage from "./pages/HomePage";
import InstancesPage from "./pages/InstancesPage";
import InstanceDetailPage from "./pages/InstanceDetailPage";
import AccountsPage from "./pages/AccountsPage";
import JavaPage from "./pages/JavaPage";
import ModsPage from "./pages/ModsPage";
import ModpacksPage from "./pages/ModpacksPage";
import ResourcePacksPage from "./pages/ResourcePacksPage";
import ShadersPage from "./pages/ShadersPage";
import DownloadsPage from "./pages/DownloadsPage";
import SettingsPage from "./pages/SettingsPage";
import StoragePage from "./pages/StoragePage";

// The 3D skin viewer pulls in three.js (~600 kB), so SkinsPage is loaded on demand to
// keep it out of the initial bundle.
const AdminPage = lazy(() => import("./pages/AdminPage"));
const SkinsPage = lazy(() => import("./pages/SkinsPage"));
const WardrobePage = lazy(() => import("./pages/WardrobePage"));

export default function App() {
  const location = useLocation();
  const routeContent = useRef<HTMLDivElement>(null);

  // A new page starts at the top, not where the last one was scrolled to.
  useEffect(() => {
    routeContent.current?.closest("main")?.scrollTo({ top: 0 });
  }, [location.pathname]);

  useEffect(() => {
    const element = routeContent.current;
    if (!element) return;
    // Restart the presentation only, preserving route component state on parameter changes.
    element.classList.remove("yz-route");
    void element.offsetWidth;
    element.classList.add("yz-route");
  }, [location.pathname]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const appendLogs = useLaunchStore((s) => s.appendLogs);
  const markRunning = useLaunchStore((s) => s.markRunning);
  const markCrashed = useLaunchStore((s) => s.markCrashed);
  const refreshRunning = useLaunchStore((s) => s.refreshRunning);
  const refreshAccounts = useAccountStore((s) => s.refresh);
  const hydrateActivities = useActivityStore((s) => s.hydrate);
  const applyActivityUpdate = useActivityStore((s) => s.applyUpdate);
  const applyActivityRemoved = useActivityStore((s) => s.applyRemoved);

  // Load the account list once at app start so the bottom-left selector,
  // home screen, and accounts page all read from the same populated store.
  useEffect(() => {
    refreshAccounts();
  }, [refreshAccounts]);

  // Apply appearance settings (UI scale / compact mode / animations) on startup and
  // again whenever Settings saves (via a custom event from the settings page).
  useEffect(() => {
    const apply = () => window.noxara.getSettings().then(applyAppearance).catch(() => undefined);
    apply();
    window.addEventListener("noxara:settings-applied", apply);
    return () => window.removeEventListener("noxara:settings-applied", apply);
  }, []);

  useEffect(() => {
    const offStarted = window.noxara.onGameStarted((p) => markRunning(p.instanceId, true));
    const offOutput = window.noxara.onGameOutputBatch((batch) => {
      // One zustand set per batch (not per line) — see useLaunchStore.appendLogs. The
      // main process coalesces game.output at a bounded rate precisely so a chatty game
      // can't push thousands of IPC messages / re-renders per second and freeze the UI.
      appendLogs(batch);
      const seen = new Set<string>();
      for (const p of batch) {
        if (!seen.has(p.instanceId)) {
          seen.add(p.instanceId);
          markRunning(p.instanceId, true);
        }
      }
    });
    const offExit = window.noxara.onGameExit((p) => {
      // Read the stop flag BEFORE markRunning clears it: an exit following a user-
      // initiated Stop is a normal shutdown, not a crash (the core reports any killed
      // process as exited non-zero, which would otherwise look like a crash).
      const userStopped = useLaunchStore.getState().stoppingInstanceIds.has(p.instanceId);
      markRunning(p.instanceId, false);
      if (p.crashed && !userStopped) {
        // Diagnose from the real log tail + exit code, then let the UI surface the
        // CrashInfo (banner with VIEW LOG / COPY ERROR / RESTART / REPAIR) wherever
        // the instance is shown. Clear is handled by launchInstance() on retry.
        // Read logs imperatively so this subscription never re-binds on new output.
        const tail = useLaunchStore.getState().logsByInstance[p.instanceId] ?? [];
        const info = analyzeCrash(tail, p.code);
        markCrashed(p.instanceId, info);
        toast.error(info.reason, p.code !== null ? `Exit code ${p.code}` : undefined);
      }
    });

    // Global activity registry (overlay + Downloads pages) — subscribe + seed once.
    const offActivityUpdated = window.noxara.onActivityUpdated((p) => applyActivityUpdate(p));
    const offActivityRemoved = window.noxara.onActivityRemoved((p) => applyActivityRemoved(p));
    hydrateActivities();
    const offSecurity = window.noxara.onSecurityEvent((event) =>
      toast.error("Noxara blocked something", `${event.message}. See Settings > Security.`)
    );

    // Reconcile running state against the core's actual process registry so the UI
    // stays accurate even if a process is killed manually or crashes without events.
    refreshRunning();
    const pollTimer = setInterval(refreshRunning, 4000);
    const onFocus = () => refreshRunning();
    window.addEventListener("focus", onFocus);

    return () => {
      offStarted();
      offOutput();
      offExit();
      offActivityUpdated();
      offActivityRemoved();
      offSecurity();
      clearInterval(pollTimer);
      window.removeEventListener("focus", onFocus);
    };
  }, [appendLogs, markRunning, markCrashed, refreshRunning, applyActivityUpdate, applyActivityRemoved, hydrateActivities]);

  // Ctrl/Cmd+K opens the global search palette anywhere in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-noxara-black">
      <PointerLight />
      <TitleBar onOpenSearch={() => setPaletteOpen(true)} />
      <div className="flex flex-1 min-h-0">
        <Sidebar />
        <main className="relative flex-1 min-w-0 overflow-y-auto overflow-x-hidden">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center p-8">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-noxara-border border-t-noxara-text" />
              </div>
            }
          >
            <div className="yz-route" ref={routeContent}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/instances" element={<InstancesPage />} />
              <Route path="/instances/:id" element={<InstanceDetailPage />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/java" element={<JavaPage />} />
              <Route path="/modpacks" element={<ModpacksPage />} />
              <Route path="/mods" element={<ModsPage />} />
              <Route path="/resourcepacks" element={<ResourcePacksPage />} />
              <Route path="/shaders" element={<ShadersPage />} />
              <Route path="/servers" element={<Navigate to="/" replace />} />
              <Route path="/skins" element={<SkinsPage />} />
              <Route path="/wardrobe" element={<WardrobePage />} />
              <Route path="/downloads" element={<DownloadsPage />} />
              <Route path="/storage" element={<StoragePage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
            </div>
          </Suspense>
        </main>
      </div>
      <ActivityOverlay />
      <ToastContainer />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
