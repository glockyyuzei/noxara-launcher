import { NavLink } from "react-router-dom";
import { useState } from "react";
import {
  Home,
  Boxes,
  Package,
  Puzzle,
  Image,
  Sparkles,
  Users,
  Shirt,
  Flag,
  Coffee,
  Download,
  HardDrive,
  Settings,
  ShieldCheck,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { useNoxaraStore } from "../stores/useNoxaraStore";
import { Tooltip } from "../components/Tooltip";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true, section: "Main" },
  { to: "/instances", label: "Instances", icon: Boxes, end: false, section: "Main" },
  { to: "/modpacks", label: "Modpacks", icon: Package, end: false, section: "Content" },
  { to: "/mods", label: "Mods", icon: Puzzle, end: false, section: "Content" },
  { to: "/resourcepacks", label: "Resource Packs", icon: Image, end: false, section: "Content" },
  { to: "/shaders", label: "Shaders", icon: Sparkles, end: false, section: "Content" },
  { to: "/accounts", label: "Accounts", icon: Users, end: false, section: "Account" },
  { to: "/wardrobe", label: "Wardrobe", icon: Flag, end: false, section: "Account" },
  { to: "/skins", label: "Skins", icon: Shirt, end: false, section: "Account" },
  { to: "/java", label: "Java", icon: Coffee, end: false, section: "System" },
  { to: "/downloads", label: "Downloads", icon: Download, end: false, section: "System" },
  { to: "/storage", label: "Storage", icon: HardDrive, end: false, section: "System" },
  { to: "/settings", label: "Settings", icon: Settings, end: false, section: "System" },
] as const;
/** Only for people in the Noxara team. The website checks it again for everything. */
const ADMIN = { to: "/admin", label: "Admin", icon: ShieldCheck, end: false, section: "Noxara team" } as const;

const SECTION_ORDER = ["Main", "Noxara team", "Content", "Account", "System"] as const;

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const admin = useNoxaraStore((s) => !!s.account?.admin);

  return (
    <aside
      data-collapsed={collapsed}
      className="yz-sidebar shrink-0 flex flex-col bg-noxara-void/60 border-r border-noxara-border"
    >
      <nav aria-label="Main navigation" className="flex-1 py-5 px-2.5 space-y-5 overflow-y-auto overflow-x-hidden">
        {SECTION_ORDER.map((section) => {
          const items = [...NAV_ITEMS, ...(admin ? [ADMIN] : [])].filter((i) => i.section === section);
          if (!items.length) return null;
          return (
            <div key={section}>
              {!collapsed && (
                <p className="px-3 mb-1.5 yz-label">
                  {section}
                </p>
              )}
              <div className="space-y-0.5">
                {items.map(({ to, label, icon: Icon, end }) => {
                  const link = (
                    <NavLink
                      key={to}
                      to={to}
                      aria-label={label}
                      end={end}
                      className="yz-nav-item group flex items-center gap-3 px-2.5 py-2 text-sm text-noxara-subtle yz-focus-ring"
                    >
                      <Icon size={17} className="shrink-0" strokeWidth={1.7} />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </NavLink>
                  );
                  return collapsed ? (
                    <Tooltip key={to} label={label} side="right">
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="yz-account-footer border-t border-noxara-border">
        <Tooltip label={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="right">
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="w-full yz-btn-secondary !px-2 !py-1.5 yz-focus-ring"
          >
            {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            {!collapsed && <span className="text-xs">Collapse</span>}
          </button>
        </Tooltip>
      </div>
    </aside>
  );
}
