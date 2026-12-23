import { Link } from "react-router-dom";
import { Boxes, FolderOpen, Plus } from "lucide-react";
import type { InstanceRecord } from "@shared/types/ipc";
import { loaderDisplayName } from "../lib/loaders";
import { toast } from "../stores/useToastStore";
import { InstanceCover } from "./InstanceCover";
import { Facts, SidePanel } from "./PageParts";

/** Side box on the browse pages: which instance new things go into. */
export function TargetPanel({ instances, selected, onSelect, emptyText }: {
  instances: InstanceRecord[];
  selected: InstanceRecord | null;
  onSelect: (id: string) => void;
  emptyText: string;
}) {
  if (!selected) {
    return (
      <SidePanel title="Installing to" icon={Boxes}>
        <p className="mb-4 text-xs text-noxara-muted">{emptyText}</p>
        <Link to="/instances?create=1" className="yz-btn-secondary w-full"><Plus size={14} /> New instance</Link>
      </SidePanel>
    );
  }
  return (
    <SidePanel title="Installing to" icon={Boxes}>
      <Link to={`/instances/${selected.id}`} aria-label={`Open ${selected.name}`} className="group mb-3 block yz-focus-ring">
        <InstanceCover seed={selected.id} className="h-28 w-full rounded-lg" compact />
      </Link>
      <select value={selected.id} aria-label="Installation target" onChange={(e) => onSelect(e.target.value)} className="yz-select mb-4 w-full text-xs">
        {instances.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
      <Facts rows={[
        ["Minecraft", selected.minecraftVersion],
        ["Loader", loaderDisplayName(selected.loader)],
      ]} />
      <button
        onClick={() => window.noxara.openInstanceFolder(selected.id).catch((e) => toast.error("Couldn't open the folder", e instanceof Error ? e.message : undefined))}
        className="yz-btn-secondary mt-4 w-full"
      >
        <FolderOpen size={14} /> Open folder
      </button>
    </SidePanel>
  );
}
