import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { SecurityEvent, SecurityEventKind } from "@shared/types/ipc";

const LABELS: Record<SecurityEventKind, string> = {
  "blocked-host": "Unknown server",
  "bad-checksum": "Wrong checksum",
  "blocked-path": "Unsafe path",
  "bad-input": "Invalid request",
  tampered: "Changed file",
  change: "Change",
};

const SHOWN = 8;

/** The local security log: what was refused, and important changes. */
export function SecurityPanel() {
  const [events, setEvents] = useState<SecurityEvent[] | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    const load = () => window.noxara.listSecurityEvents().then(setEvents).catch(() => setEvents([]));
    void load();
    return window.noxara.onSecurityEvent(() => void load());
  }, []);

  const shown = all ? events ?? [] : (events ?? []).slice(0, SHOWN);
  return (
    <div className="yz-card px-5 py-2">
      <div className="flex items-center gap-2 py-3">
        <ShieldCheck size={15} className="text-noxara-subtle" />
        <h2 className="text-sm font-semibold text-noxara-text">Security</h2>
      </div>
      <p className="text-xs text-noxara-muted pb-3">
        Anything the launcher refused, plus account, Java and folder changes. If you see something you didn't do,
        remove your account here and check your Microsoft account. This list stays on this computer.
      </p>
      {events?.length === 0 && <p className="text-sm text-noxara-subtle pb-3">Nothing to report.</p>}
      {shown.length > 0 && (
        <ul className="pb-3 space-y-3">
          {shown.map((event, i) => (
            <li key={`${event.at}-${i}`}>
              <div className="text-sm text-noxara-text break-words">{event.message}</div>
              <div className="text-xs text-noxara-muted mt-0.5">
                {LABELS[event.kind] ?? event.kind} · {new Date(event.at).toLocaleString()}
              </div>
            </li>
          ))}
        </ul>
      )}
      {(events?.length ?? 0) > SHOWN && (
        <button onClick={() => setAll(!all)} className="yz-btn-ghost text-xs mb-3">
          {all ? "Show less" : `Show all ${events!.length}`}
        </button>
      )}
    </div>
  );
}
