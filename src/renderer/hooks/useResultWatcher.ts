import { useEffect, useEffectEvent, useState } from "react";
import type { ResultFile } from "../../shared/ipc-contracts";
import { useElectronAPI } from "./useElectronAPI";

export interface ResultWatcherState {
  /** Folder being watched, or null when not watching. */
  directory: string | null;
  error: string | null;
  start: (directory?: string) => Promise<boolean>;
  stop: () => Promise<void>;
}

/**
 * Watches RaceRoom's results folder and calls `onFile` for every race that ends
 * after `start`. Watching ends when the component unmounts. Electron only.
 */
export const useResultWatcher = (
  onFile: (file: ResultFile) => void,
): ResultWatcherState => {
  const { isElectron } = useElectronAPI();
  const [directory, setDirectory] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handleFile = useEffectEvent(onFile);

  useEffect(() => {
    if (!isElectron) return undefined;

    const unsubscribe = globalThis.electron.onResultFile((file) => {
      handleFile(file);
    });
    return () => {
      unsubscribe();
      void globalThis.electron.stopWatchingResults();
    };
  }, [isElectron]);

  const start = async (customDirectory?: string): Promise<boolean> => {
    const result = await globalThis.electron.watchResults({
      sinceMs: Date.now(),
      directory: customDirectory,
    });
    setDirectory(result.success ? result.data.directory : null);
    setError(result.success ? null : result.error);
    return result.success;
  };

  const stop = async (): Promise<void> => {
    await globalThis.electron.stopWatchingResults();
    setDirectory(null);
  };

  return { directory, error, start, stop };
};
