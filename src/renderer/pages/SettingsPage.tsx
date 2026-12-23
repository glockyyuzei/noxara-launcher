import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Save,
  FolderOpen,
  Coffee,
  RefreshCw,
  RotateCcw,
  Rocket,
  Palette,
  Wrench,
  UserRound,
  ArrowRight,
  MessagesSquare,
  Info,
  ListTree,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import type { LauncherSettings } from "@shared/types/ipc";
import { PageHeader } from "../components/PageHeader";
import { Facts, PageColumns, SidePanel, StatRow } from "../components/PageParts";
import { SecurityPanel } from "../components/SecurityPanel";
import { motionAllowed } from "../lib/motion";
import { Separator } from "../components/ui/separator";
import { notifySettingsApplied } from "../lib/appearance";
import { toast } from "../stores/useToastStore";
import { version } from "../../../package.json";

function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`yz-switch relative w-10 h-6 transition-colors shrink-0 ${
        checked ? "bg-noxara-white" : "bg-noxara-elevated border border-noxara-border-strong"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 transition-transform ${
          checked ? "translate-x-4 bg-noxara-black" : "bg-noxara-subtle"
        }`}
      />
      <span className="sr-only">{label}</span>
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-lg border border-noxara-border bg-noxara-black p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
            value === option.value
              ? "bg-noxara-white text-noxara-black"
              : "text-noxara-muted hover:text-noxara-text"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Row({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-3.5">
      <div className="min-w-0">
        <div className="text-sm text-noxara-text">{title}</div>
        <div className="text-xs text-noxara-muted mt-0.5">{description}</div>
      </div>
      <div className="shrink-0 flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Links in the side column, in the order of the page. */
const SECTIONS: Array<[id: string, name: string, icon: LucideIcon]> = [
  ["set-general", "General", Rocket],
  ["set-privacy", "Privacy", MessagesSquare],
  ["set-appearance", "Appearance", Palette],
  ["set-game-directory", "Game Directory", FolderOpen],
  ["set-java-runtime", "Java & Runtime", Coffee],
  ["set-launch", "Launch", Rocket],
  ["set-downloading", "Downloading", RefreshCw],
  ["set-advanced", "Advanced", Wrench],
  ["set-accounts", "Accounts", UserRound],
  ["set-security", "Security", ShieldCheck],
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<LauncherSettings | null>(null);
  const [draft, setDraft] = useState<LauncherSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.noxara
      .getSettings()
      .then((s) => {
        setSettings(s);
        setDraft(s);
      })
      .catch((e) => toast.error("Couldn't load settings", e instanceof Error ? e.message : undefined));
  }, []);

  if (!settings || !draft) {
    return (
      <div className="yz-page">
        <PageHeader title="Settings" subtitle="Launcher-wide preferences." />
        <div className="space-y-2">
          <div className="yz-skeleton h-14 rounded-md" />
          <div className="yz-skeleton h-14 rounded-md" />
          <div className="yz-skeleton h-14 rounded-md" />
        </div>
      </div>
    );
  }

  const dirty = JSON.stringify(settings) !== JSON.stringify(draft);

  const set = <K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  async function handleSave() {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await window.noxara.setSettings(draft);
      setSettings(saved);
      setDraft(saved);
      notifySettingsApplied();
      toast.success("Settings saved", "Changes will apply to new instances and future launches.");
    } catch (e) {
      toast.error("Couldn't save settings", e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    try {
      await resetToDefaults();
    } catch (e) {
      toast.error("Couldn't reset settings", e instanceof Error ? e.message : undefined);
    }
  }

  async function resetToDefaults() {
    const saved = await window.noxara.setSettings({
      gameDir: "",
      defaultJavaPath: "",
      autoDetectJava: true,
      defaultMinRamMb: 2048,
      defaultMaxRamMb: 4096,
      launchWidth: 854,
      launchHeight: 480,
      minimizeOnLaunch: false,
      closeOnLaunch: false,
      startMinimized: false,
      showSnapshots: false,
      maxConcurrentDownloads: 8,
      startOnBoot: false,
      minimizeToTray: false,
      confirmBeforeCloseRunningInstances: true,
      discordRpc: true,
      discordServerPrivacy: "domain",
      shareOnline: true,
      noxaraMenus: true,
      noxaraSpeed: true,
      noxaraPlayers: null,
      uiScale: 1,
      compactMode: false,
      uiTheme: "dark",
      motionPreference: "full",
      ui3dEffects: true,
      downloadRetryCount: 3,
      downloadTimeoutSec: 120,
      debugMode: false,
    });
    setSettings(saved);
    setDraft(saved);
    notifySettingsApplied();
    toast.success("Settings reset to defaults");
  }

  return (
    <div className="yz-page">
      <PageHeader
        title="Settings"
          subtitle="Launcher-wide preferences. Apply updates with Save Changes."
        actions={
          <>
            <button onClick={handleReset} className="yz-btn-ghost text-xs">
              <RotateCcw size={13} /> Reset
            </button>
            <button onClick={handleSave} disabled={!dirty || saving} className="yz-btn-primary text-sm disabled:opacity-40">
              <Save size={14} /> {saving ? "Saving…" : "Save Changes"}
            </button>
          </>
        }
      />

      <StatRow stats={[
        { label: "Version", value: version, hint: "Noxara Launcher" },
        { label: "Memory per instance", value: `${(settings.defaultMaxRamMb / 1024).toFixed(1).replace(/\.0$/, "")} GB`, hint: "For new instances" },
        { label: "Java", value: settings.autoDetectJava ? "Automatic" : "Your own path" },
        { label: "Changes", value: dirty ? "Not saved yet" : "All saved" },
      ]} />

      <PageColumns label="Settings sections" aside={
        <div className="yz-sticky grid gap-4">
          <SidePanel title="On this page" icon={ListTree}>
            <nav className="-mx-2.5 grid gap-0.5">
              {SECTIONS.map(([id, name, Icon]) => (
                <button
                  key={id}
                  onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "start" })}
                  className="yz-side-link"
                >
                  <Icon size={14} /> {name}
                </button>
              ))}
            </nav>
            <button onClick={handleSave} disabled={!dirty || saving} className="yz-btn-primary mt-4 w-full disabled:opacity-40">
              <Save size={14} /> {saving ? "Saving…" : dirty ? "Save Changes" : "Saved"}
            </button>
          </SidePanel>
          <SidePanel title="About" icon={Info}>
            <Facts rows={[["Version", version], ["Made by", "Glocky Yuzei"], ["License", "MIT"]]} />
          </SidePanel>
        </div>
      }>
      <section id="set-general" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <Rocket size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">General</h2>
        </div>
        <Row
          title="Start Noxara when Windows starts"
          description="Launch the launcher automatically when you sign in."
        >
          <Toggle checked={draft.startOnBoot} onChange={(v) => set("startOnBoot", v)} label="Start on boot" />
        </Row>
        <Separator />
        <Row
          title="Minimize to tray"
          description="Hide to the system tray when you minimize the launcher window instead of minimizing to the taskbar."
        >
          <Toggle checked={draft.minimizeToTray} onChange={(v) => set("minimizeToTray", v)} label="Minimize to tray" />
        </Row>
        <Separator />
        <Row
          title="Confirm before closing with instances running"
          description="Ask for confirmation when you close the launcher while Minecraft processes are still running."
        >
          <Toggle
            checked={draft.confirmBeforeCloseRunningInstances}
            onChange={(v) => set("confirmBeforeCloseRunningInstances", v)}
            label="Confirm before closing with instances running"
          />
        </Row>
      </section>

      <section id="set-privacy" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <MessagesSquare size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Privacy</h2>
        </div>
        <Row
          title="Hide server address in Discord status"
          description="Raw IP addresses are never shared. Choose whether to show a domain, hide the address, or disable Discord presence. Applies after saving."
        >
          <select className="yz-select text-xs" aria-label="Hide server address in Discord status"
            value={draft.discordRpc ? draft.discordServerPrivacy : "disabled"}
            onChange={(event) => {
              const privacy = event.target.value as LauncherSettings["discordServerPrivacy"];
              setDraft((current) => current ? { ...current, discordServerPrivacy: privacy, discordRpc: privacy !== "disabled" } : current);
            }}>
            <option value="domain">Show domain only</option>
            <option value="hide">Hide completely</option>
            <option value="disabled">Disable Discord presence</option>
          </select>
        </Row>
        <Row
          title="Count me as online"
          description="Adds this launcher to the online number that the Noxara team sees. It sends a random number that changes with every start, and nothing about you."
        >
          <Toggle checked={draft.shareOnline} onChange={(v) => set("shareOnline", v)} label="Count me as online" />
        </Row>
      </section>

      <section id="set-appearance" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <Palette size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Appearance</h2>
        </div>
        <Row
          title="Noxara menus in Minecraft"
          description="Shows the Noxara main menu and ESC screen in the game, on Minecraft 26.3 for now. A Vanilla instance then starts with Fabric. Turn it off for Minecraft exactly as it is."
        >
          <Toggle checked={draft.noxaraMenus} onChange={(v) => set("noxaraMenus", v)} label="Noxara menus in Minecraft" />
        </Row>
        <Row
          title="Speed mods in Noxara Client"
          description="Adds Sodium, Lithium, FerriteCore, ImmediatelyFast and BadOptimizations. They are made by others and come straight from Modrinth. If you have one of them in your instance, yours is used."
        >
          <Toggle checked={draft.noxaraSpeed} onChange={(v) => set("noxaraSpeed", v)} label="Speed mods in Noxara Client" />
        </Row>
        <Row
          title="Other Noxara players"
          description="Shows their icon and cloaks in Noxara Client, and shows them yours. The game tells the Noxara website which players are on your server and a code made from the server address, not the address itself."
        >
          <Toggle checked={draft.noxaraPlayers === true} onChange={(v) => set("noxaraPlayers", v)} label="Other Noxara players" />
        </Row>
        <Row
          title="UI scale"
          description="Scales the whole interface. Applies immediately after saving."
        >
          <div className="flex items-center gap-3 w-64 max-w-[50vw]">
            <span className="text-xs text-noxara-muted shrink-0">70%</span>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={draft.uiScale}
              onChange={(e) => set("uiScale", Number(e.target.value))}
              className="yz-range flex-1"
              aria-label="UI scale"
            />
            <span className="text-xs text-noxara-muted shrink-0 tabular-nums">
              {Math.round(draft.uiScale * 100)}%
            </span>
          </div>
        </Row>
        <Separator />
        <Row
          title="Compact mode"
          description="Tighter padding so more instances and content fit on screen."
        >
          <Toggle checked={draft.compactMode} onChange={(v) => set("compactMode", v)} label="Compact mode" />
        </Row>
        <Separator />
        <Row
          title="Theme"
          description="Dark is the launcher's native palette. Light keeps the same monochrome system."
        >
          <Segmented
            label="Theme"
            value={draft.uiTheme}
            onChange={(value) => set("uiTheme", value)}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
          />
        </Row>
        <Separator />
        <Row
          title="Motion"
          description="Controls page, card and dialog animations. Follow system respects your OS reduced-motion setting."
        >
          <Segmented
            label="Motion"
            value={draft.motionPreference}
            onChange={(value) => set("motionPreference", value)}
            options={[
              { value: "full", label: "Full" },
              { value: "system", label: "System" },
              { value: "off", label: "Reduced" },
            ]}
          />
        </Row>
        <Separator />
        <Row
          title="3D effects"
          description="Interactive island on the home screen and the 3D skin preview. Turn off to save GPU power; the launcher switches to static artwork automatically when WebGL is unavailable."
        >
          <Toggle checked={draft.ui3dEffects} onChange={(v) => set("ui3dEffects", v)} label="3D effects" />
        </Row>
      </section>

      <section id="set-game-directory" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <FolderOpen size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Game Directory</h2>
        </div>
        <Row title="Instance location" description="Where new instances are created. Use Browse to pick another folder.">
          <div className="flex items-center gap-2 w-72 max-w-[50vw]">
            <input
              value={draft.gameDir}
              aria-label="Game directory"
              readOnly
              placeholder="Default (inside launcher data)"
              className="yz-input w-full text-xs font-mono"
            />
            <button
              onClick={async () => {
                const picked = await window.noxara.pickFolder("Choose a game directory");
                if (picked) set("gameDir", picked);
              }}
              className="yz-btn-secondary text-xs px-2.5 py-1.5 shrink-0"
            >
              Browse
            </button>
            {draft.gameDir && (
              <button onClick={() => set("gameDir", "")} className="yz-btn-ghost text-xs px-2.5 py-1.5 shrink-0">
                Default
              </button>
            )}
          </div>
        </Row>
      </section>

      <section id="set-java-runtime" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <Coffee size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Java & Runtime</h2>
        </div>
        <Row
          title="Auto-detect Java"
          description="Automatically pick the best installed Java runtime for each Minecraft version."
        >
          <Toggle checked={draft.autoDetectJava} onChange={(v) => set("autoDetectJava", v)} label="Auto-detect Java" />
        </Row>
        <Row
          title="Default Java path"
          description="Used when auto-detect is off and an instance has no Java pinned."
        >
          <div className="flex items-center gap-2 w-72 max-w-[50vw]">
            <input
              value={draft.defaultJavaPath}
              aria-label="Default Java executable"
              onChange={(e) => set("defaultJavaPath", e.target.value)}
              disabled={draft.autoDetectJava}
              placeholder="No default Java"
              className="yz-input w-full text-xs font-mono disabled:opacity-40"
            />
            <button
              disabled={draft.autoDetectJava}
              onClick={async () => {
                const picked = await window.noxara.pickJavaExecutable();
                if (picked) set("defaultJavaPath", picked);
              }}
              className="yz-btn-secondary text-xs px-2.5 py-1.5 shrink-0 disabled:opacity-40"
            >
              Browse
            </button>
          </div>
        </Row>
        <Row
          title="Default memory"
          description="RAM allocated to new instances (min – max)."
        >
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={512}
              step={512}
              value={draft.defaultMinRamMb}
              onChange={(e) => set("defaultMinRamMb", Math.max(512, Number(e.target.value) || 512))}
              className="yz-input w-24 text-xs"
              aria-label="Default minimum RAM (MB)"
            />
            <span className="text-xs text-noxara-muted">to</span>
            <input
              type="number"
              min={512}
              step={512}
              value={draft.defaultMaxRamMb}
              onChange={(e) => set("defaultMaxRamMb", Math.max(512, Number(e.target.value) || 512))}
              className="yz-input w-24 text-xs"
              aria-label="Default maximum RAM (MB)"
            />
            <span className="text-xs text-noxara-muted">MB</span>
          </div>
        </Row>
      </section>

      <section id="set-launch" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <RefreshCw size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Launch</h2>
        </div>
        <Row
          title="Default window size"
          description="Resolution used by new instances unless the game overrides it."
        >
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={320}
              value={draft.launchWidth}
              onChange={(e) => set("launchWidth", Math.max(320, Number(e.target.value) || 320))}
              className="yz-input w-20 text-xs"
              aria-label="Window width"
            />
            <span className="text-xs text-noxara-muted">×</span>
            <input
              type="number"
              min={240}
              value={draft.launchHeight}
              onChange={(e) => set("launchHeight", Math.max(240, Number(e.target.value) || 240))}
              className="yz-input w-20 text-xs"
              aria-label="Window height"
            />
            <span className="text-xs text-noxara-muted">px</span>
          </div>
        </Row>
        <Separator />
        <Row
          title="Minimize on launch"
          description="Minimize the launcher window while the game is running."
        >
          <Toggle checked={draft.minimizeOnLaunch} onChange={(v) => set("minimizeOnLaunch", v)} label="Minimize on launch" />
        </Row>
        <Row
          title="Close window on launch"
          description="Close the launcher window when the game starts; the launcher quits once the game exits (it stays alive in the background so the game keeps running)."
        >
          <Toggle checked={draft.closeOnLaunch} onChange={(v) => set("closeOnLaunch", v)} label="Close window on launch" />
        </Row>
        <Row
          title="Start minimized"
          description="Open the launcher hidden to the taskbar."
        >
          <Toggle checked={draft.startMinimized} onChange={(v) => set("startMinimized", v)} label="Start minimized" />
        </Row>
      </section>

      <section id="set-downloading" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <RefreshCw size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Downloading</h2>
        </div>
        <Row
          title="Show snapshots"
          description="List snapshot Minecraft versions when creating instances."
        >
          <Toggle checked={draft.showSnapshots} onChange={(v) => set("showSnapshots", v)} label="Show snapshots" />
        </Row>
        <Row
          title="Concurrent downloads"
          description="How many files the launcher can download at once (1–16)."
        >
          <input
            type="number"
            min={1}
            max={16}
            value={draft.maxConcurrentDownloads}
            onChange={(e) =>
              set("maxConcurrentDownloads", Math.min(16, Math.max(1, Number(e.target.value) || 1)))
            }
            className="yz-input w-20 text-xs"
            aria-label="Concurrent downloads"
          />
        </Row>
        <Separator />
        <Row
          title="Download retries"
          description="How many times the launcher retries a failed file download (1–5)."
        >
          <input
            type="number"
            min={1}
            max={5}
            value={draft.downloadRetryCount}
            onChange={(e) =>
              set("downloadRetryCount", Math.min(5, Math.max(1, Math.round(Number(e.target.value) || 1))))
            }
            className="yz-input w-20 text-xs"
            aria-label="Download retries"
          />
        </Row>
        <Row
          title="Per-request timeout"
          description="Seconds before a single file download is considered stalled and retried (30–600)."
        >
          <input
            type="number"
            min={30}
            max={600}
            step={10}
            value={draft.downloadTimeoutSec}
            onChange={(e) =>
              set("downloadTimeoutSec", Math.min(600, Math.max(30, Math.round(Number(e.target.value) || 30))))
            }
            className="yz-input w-24 text-xs"
            aria-label="Per-request timeout (seconds)"
          />
          <span className="text-xs text-noxara-muted">sec</span>
        </Row>
      </section>

      <section id="set-advanced" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <Wrench size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Advanced</h2>
        </div>
        <Row
          title="Debug logging"
          description="Log verbose diagnostics from the launcher and its core engine. Takes effect on the next launch of Noxara."
        >
          <Toggle checked={draft.debugMode} onChange={(v) => set("debugMode", v)} label="Debug logging" />
        </Row>
        <Separator />
        <Row title="Data directory" description="Libraries, assets, versions, Java runtimes and instances live here.">
          <button onClick={() => window.noxara.openDataDirectory()} className="yz-btn-secondary text-xs px-2.5 py-1.5">
            <FolderOpen size={13} /> Open data directory
          </button>
        </Row>
      </section>

      <section id="set-accounts" className="yz-card yz-anchor px-5 py-2">
        <div className="flex items-center gap-2 py-3">
          <UserRound size={15} className="text-noxara-subtle" />
          <h2 className="text-sm font-semibold text-noxara-text">Accounts</h2>
        </div>
        <Row
          title="Microsoft & offline profiles"
          description="Manage signed-in Microsoft accounts and offline profiles."
        >
          <Link to="/accounts" className="yz-btn-secondary text-xs px-2.5 py-1.5">
            Manage accounts <ArrowRight size={13} />
          </Link>
        </Row>
      </section>

      <section id="set-security" className="yz-anchor"><SecurityPanel /></section>

      </PageColumns>
    </div>
  );
}
