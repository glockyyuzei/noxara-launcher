import { create } from "zustand";
import type { NoxaraAccount } from "@shared/types/ipc";
import { toast } from "./useToastStore";

const astrals = (n: number) => `${n} ${n === 1 ? "Astral" : "Astrals"}`;

interface NoxaraState {
  account: NoxaraAccount | null;
  loaded: boolean;
  error: string | null;
  set: (account: NoxaraAccount | null) => void;
  load: () => Promise<void>;
}

/** The Noxara account from the website, shared by the title bar and the Accounts page. */
export const useNoxaraStore = create<NoxaraState>((set) => ({
  account: null,
  loaded: false,
  error: null,
  set: (account) => {
    set({ account, loaded: true, error: null });
    if (account?.collected) toast.success(`You got ${astrals(account.collected)}`, account.streak > 1 ? `Day ${account.streak} in a row` : "Come back tomorrow to start a row of days");
  },
  load: async () => {
    try {
      useNoxaraStore.getState().set(await window.noxara.getNoxaraAccount());
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : "The Noxara website did not answer." });
    }
  },
}));
