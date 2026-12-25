// src/main/resultWatcher.ts
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { ResultFile } from "../shared/ipc-contracts";

const POLL_INTERVAL_MS = 2000;

/** Race files only: "Race1.txt" or "2026_12_25_22_30_00_Race1.txt". */
const RACE_FILE = /(^|_)Race\d*\.(txt|json)$/i;

interface ResultWatcherOptions {
  directory: string;
  sinceMs: number;
  onFile: (file: ResultFile) => void;
  onError: (error: Error) => void;
}

export interface ResultWatcher {
  start: (intervalMs?: number) => void;
  stop: () => void;
  poll: () => Promise<void>;
}

/**
 * Reports races that appear in RaceRoom's results folder.
 *
 * It polls instead of using fs.watch because the game writes a file in several
 * steps: a file is ready when its size did not change between two polls.
 */
export const createResultWatcher = ({
  directory,
  sinceMs,
  onFile,
  onError,
}: ResultWatcherOptions): ResultWatcher => {
  // Reported or too old. Names carry a timestamp, so they are never reused.
  const settled = new Set<string>();
  const lastSizes = new Map<string, number>();
  let timer: NodeJS.Timeout | undefined;
  let polling = false;
  let stopped = false;
  // Folder or file name → last problem, so that a retry every 2 s logs it once
  const reportedErrors = new Map<string, string>();

  const attempt = async (name: string, action: () => Promise<void>) => {
    try {
      await action();
      reportedErrors.delete(name);
    } catch (error) {
      const { message } = error as Error;
      if (reportedErrors.get(name) !== message) onError(error as Error);
      reportedErrors.set(name, message);
    }
  };

  const checkFile = async (fileName: string): Promise<void> => {
    const filePath = path.join(directory, fileName);
    const { size, mtimeMs } = await stat(filePath);
    if (mtimeMs < sinceMs) {
      settled.add(fileName);
      return;
    }

    const isStable = size > 0 && lastSizes.get(fileName) === size;
    lastSizes.set(fileName, size);
    if (!isStable) return;

    const content = await readFile(filePath, "utf8");
    if (stopped) return;
    settled.add(fileName);
    onFile({ fileName, modifiedAtMs: mtimeMs, content });
  };

  const poll = async (): Promise<void> => {
    // A slow disk must not pile up overlapping polls
    if (polling || stopped) return;
    polling = true;
    await attempt(directory, async () => {
      const fileNames = await readdir(directory);
      for (const fileName of fileNames.sort()) {
        if (!RACE_FILE.test(fileName) || settled.has(fileName)) continue;
        // A locked file is tried again at the next poll and must not block the others
        await attempt(fileName, () => checkFile(fileName));
      }
    });
    polling = false;
  };

  return {
    poll,
    start: (intervalMs = POLL_INTERVAL_MS) => {
      void poll();
      timer = setInterval(() => void poll(), intervalMs);
    },
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
};
