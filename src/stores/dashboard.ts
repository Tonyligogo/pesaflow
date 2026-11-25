import { create } from "zustand";

interface DashboardState {
  selectedAccountId: string | null;

  setSelectedAccount: (accountId: string | null) => void;

  resetSelectedAccount: () => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  selectedAccountId: null,

  setSelectedAccount: (accountId) =>
    set({
      selectedAccountId: accountId,
    }),

  resetSelectedAccount: () =>
    set({
      selectedAccountId: null,
    }),
}));
