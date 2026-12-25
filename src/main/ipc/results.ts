// src/main/ipc/results.ts
import { app } from "electron";
import type { BrowserWindow, IpcMain } from "electron";
import { stat } from "node:fs/promises";
import path from "node:path";
import type { WatchResultsOptions } from "../../shared/ipc-contracts";
import { createResultWatcher, type ResultWatcher } from "../resultWatcher";

const defaultResultsDirectory = (): string =>
  path.join(app.getPath("documents"), "My Games", "SimBin", "RaceRoom Racing Experience", "UserData", "Log", "Results");

const isDirectory = async (directory: string): Promise<boolean> => {
  try {
    return (await stat(directory)).isDirectory();
  } catch {
    return false;
  }
};

export function registerResultsHandlers(
  ipcMain: IpcMain,
  getWindow: () => BrowserWindow,
): void {
  let watcher: ResultWatcher | null = null;

  const stop = (): void => {
    watcher?.stop();
    watcher = null;
  };

  ipcMain.handle("results:watch", async (event, options: WatchResultsOptions) => {
    // Only the app's own page may use this channel, never an embedded frame
    if (event.senderFrame?.parent !== null) {
      return { success: false, error: "Not allowed" };
    }

    const directory = options.directory || defaultResultsDirectory();
    if (!(await isDirectory(directory))) {
      return { success: false, error: `Results folder not found: ${directory}` };
    }

    stop();
    watcher = createResultWatcher({
      directory,
      sinceMs: options.sinceMs,
      onFile: (file) => {
        const win = getWindow();
        if (!win.isDestroyed()) win.webContents.send("results:file", file);
      },
      onError: (error) => console.warn("[results:watch]", error.message),
    });
    watcher.start();
    return { success: true, data: { directory } };
  });

  ipcMain.handle("results:stopWatching", async () => {
    stop();
    return { success: true };
  });

  getWindow().once("closed", stop);
}
