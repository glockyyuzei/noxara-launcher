import { useEffect, useState } from "react";
import { RefreshCw, Coffee, Download, FolderSearch } from "lucide-react";
import type { JavaInstallation } from "@shared/types/ipc";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { Facts, PageColumns, SectionTitle, SidePanel, StatRow } from "../components/PageParts";
import { javaForMinecraft } from "../lib/javaNeeds";
import { toast } from "../stores/useToastStore";

/** Majors Noxara can auto-install via Mojang's official bundled runtimes. */
const INSTALLABLE_MAJORS = [8, 17, 21, 25] as const;

const JAVA_BY_VERSION: Array<[string, string]> = [
  ["26.1 and newer", "Java 25"],
  ["1.20.5 to 1.21.11", "Java 21"],
  ["1.18 to 1.20.4", "Java 17"],
  ["1.17", "Java 16"],
  ["1.16.5 and older", "Java 8"],
];

export default function JavaPage() {
  const [installs, setInstalls] = useState<JavaInstallation[]>([]);
  const [needs, setNeeds] = useState<Array<{ major: number; names: string[] }>>([]);
  const [loading, setLoading] = useState(true);
  const [customPath, setCustomPath] = useState("");
  const [customResult, setCustomResult] = useState<JavaInstallation | null | "invalid">(null);
  const [installing, setInstalling] = useState<number | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  function refresh() {
    setLoading(true);
    window.noxara
      .detectJava()
      .then(setInstalls)
      .catch((e) => toast.error("Couldn't look for Java", e instanceof Error ? e.message : undefined))
      .finally(() => setLoading(false));
  }
  useEffect(refresh, []);

  useEffect(() => {
    window.noxara
      .listInstances()
      .then((list) => {
        const byMajor = new Map<number, string[]>();
        for (const instance of list) {
          const major = javaForMinecraft(instance.minecraftVersion);
          if (major) byMajor.set(major, [...(byMajor.get(major) ?? []), instance.name]);
        }
        setNeeds([...byMajor].map(([major, names]) => ({ major, names })).sort((a, b) => b.major - a.major));
      })
      .catch(() => setNeeds([]));
  }, []);

  async function testCustomPath() {
    if (!customPath.trim()) return;
    try {
      const result = await window.noxara.testJavaPath(customPath);
      setCustomResult(result ?? "invalid");
    } catch (e) {
      setCustomResult(null);
      toast.error("Couldn't test that path", e instanceof Error ? e.message : undefined);
    }
  }

  async function installMajor(major: number) {
    setInstalling(major);
    setInstallError(null);
    try {
      // Progress shows in the global activity overlay; the returned installation is
      // also verified and detected, so refresh the list to surface it here too.
      const installed = await window.noxara.ensureJavaRuntime(major);
      setCustomResult(installed);
      refresh();
    } catch (e) {
      setInstallError(e instanceof Error ? e.message : "Java download failed");
    } finally {
      setInstalling(null);
    }
  }

  const newest = Math.max(0, ...installs.map((j) => j.majorVersion));
  const missing = needs.filter((n) => !installs.some((j) => j.majorVersion === n.major));

  return (
    <div className="yz-page">
      <PageHeader
        title="Java"
        subtitle="Minecraft runs on Java. Noxara finds what you have and downloads what is missing."
        actions={
          <button onClick={refresh} className="yz-btn-secondary">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Rescan
          </button>
        }
      />

      <StatRow stats={[
        { label: "Found on this PC", value: loading ? "…" : installs.length },
        { label: "Newest", value: newest ? `Java ${newest}` : "None yet" },
        { label: "Your instances need", value: needs.length ? needs.map((n) => n.major).join(", ") : "Nothing yet", hint: needs.length ? "Java versions" : "Create an instance first" },
        { label: "Still missing", value: loading ? "…" : missing.length, hint: missing.length ? "Downloads at first launch" : "Ready to play" },
      ]} />

      <PageColumns label="Get Java" aside={<>
        <SidePanel title="Automatic install" icon={Download}>
          <p className="mb-4 text-xs text-noxara-muted">
            Mojang's own Java, the same one the official launcher uses. Launching a game also gets the right one by itself.
          </p>
          <div className="grid gap-2">
            {INSTALLABLE_MAJORS.map((major) => (
              <button key={major} onClick={() => installMajor(major)} disabled={installing !== null} className="yz-btn-secondary w-full disabled:opacity-50">
                {installing === major ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
                {installing === major ? `Installing Java ${major}…` : `Install Java ${major}`}
              </button>
            ))}
          </div>
          {installError && <p className="mt-3 text-xs text-noxara-error">{installError}</p>}
        </SidePanel>
        <SidePanel title="Use your own Java" icon={FolderSearch}>
          <p className="mb-3 text-xs text-noxara-muted">Check a Java that was not found. To use it, set it as the default in Settings.</p>
          <input
            value={customPath}
            aria-label="Custom Java path"
            onChange={(e) => setCustomPath(e.target.value)}
            placeholder="C:\Java\bin\java.exe"
            className="yz-input mb-2 w-full font-mono text-xs"
          />
          <button onClick={testCustomPath} disabled={!customPath.trim()} className="yz-btn-secondary w-full">Test</button>
          {customResult === "invalid" && <p className="mt-2 text-xs text-noxara-error">That path doesn't run as a valid Java executable.</p>}
          {customResult && customResult !== "invalid" && (
            <p className="mt-2 text-xs text-noxara-success">Works: Java {customResult.majorVersion} ({customResult.version})</p>
          )}
        </SidePanel>
      </>}>
        <section>
          <SectionTitle title="Installed Java" />
          <div className="space-y-2">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="yz-card px-4 py-3">
                  <div className="yz-skeleton h-4 w-40 rounded mb-2" />
                  <div className="yz-skeleton h-3 w-64 rounded" />
                </div>
              ))
            ) : installs.length === 0 ? (
              <EmptyState icon={Coffee} title="No Java found" description="That's fine. Noxara downloads the right one when you launch a game." />
            ) : (
              installs.map((j) => (
                <div key={j.path} className="yz-card yz-tile px-4 py-3 flex items-center gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-noxara-elevated text-sm font-semibold">{j.majorVersion}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-noxara-text">Java {j.version}{j.vendor ? ` · ${j.vendor}` : ""}</div>
                    <div className="truncate font-mono text-xs text-noxara-muted" title={j.path}>{j.path}</div>
                  </div>
                  <span className="shrink-0 text-xs text-noxara-subtle">{j.is64bit ? "64-bit" : "32-bit"}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section>
          <SectionTitle title="What your instances need" note="Each Minecraft version runs on its own Java version." />
          {needs.length === 0 ? (
            <div className="yz-card yz-empty p-6 text-center text-sm text-noxara-muted">Your instances and the Java they need will be listed here.</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {needs.map(({ major, names }) => {
                const ready = installs.some((j) => j.majorVersion === major);
                return (
                  <div key={major} className="yz-card yz-tile px-4 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold">Java {major}</span>
                      <span className="yz-status" data-tone={ready ? undefined : "idle"}>
                        <span className="yz-status-dot" aria-hidden="true" /> {ready ? "Installed" : "Downloads at launch"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-noxara-muted">
                      {names.slice(0, 3).join(", ")}{names.length > 3 ? ` and ${names.length - 3} more` : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <SectionTitle title="Java for each Minecraft version" note="Snapshots can differ. The launcher reads the exact one from Mojang." />
          <div className="yz-card px-5 py-4">
            <Facts rows={JAVA_BY_VERSION} />
          </div>
        </section>
      </PageColumns>
    </div>
  );
}
