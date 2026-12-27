import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LeaderboardAssets } from "../types/gameData";
import { getStorage } from "./electronStorage";

interface LeaderboardAssetsState {
  assets: LeaderboardAssets | null;
  setAssets: (assets: LeaderboardAssets) => void;
  clearAssets: () => void;
}

export const useLeaderboardAssetsStore = create<LeaderboardAssetsState>()(
  persist(
    (set) => ({
      assets: null,

      setAssets: (assets) => set({ assets }),

      clearAssets: () => set({ assets: null }),
    }),
    {
      name: "r3e-toolbox-leaderboard-assets",
      storage: getStorage<LeaderboardAssetsState>(),
      version: 1,
      partialize: (state) =>
        ({
          assets: state.assets,
        }) as LeaderboardAssetsState,
    },
  ),
);
