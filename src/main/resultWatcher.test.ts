import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResultFile } from "../shared/ipc-contracts";
import { createResultWatcher } from "./resultWatcher";

// Real file system, with a readFile that a test can make fail
vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  return { ...original, readFile: vi.fn(original.readFile) };
});

const START = new Date("2026-12-25T21:00:00Z");
const BEFORE = new Date("2026-12-25T20:59:00Z");
const AFTER = new Date("2026-12-25T21:30:00Z");

let directory: string;
let received: ResultFile[];
let errors: string[];

const write = async (fileName: string, content: string, modified: Date) => {
  const filePath = path.join(directory, fileName);
  await writeFile(filePath, content);
  await utimes(filePath, modified, modified);
};

const createWatcher = () =>
  createResultWatcher({
    directory,
    sinceMs: START.getTime(),
    onFile: (file) => received.push(file),
    onError: (error) => errors.push(error.message),
  });

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "r3e-results-"));
  received = [];
  errors = [];
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("createResultWatcher", () => {
  it("reports a new race once its size is stable, and only once", async () => {
    const watcher = createWatcher();
    await write("2026_12_25_22_30_00_Race1.txt", "result", AFTER);

    await watcher.poll();
    expect(received).toEqual([]);

    await watcher.poll();
    await watcher.poll();
    expect(received).toEqual([
      {
        fileName: "2026_12_25_22_30_00_Race1.txt",
        modifiedAtMs: AFTER.getTime(),
        content: "result",
      },
    ]);
  });

  it("waits while the game is still writing", async () => {
    const watcher = createWatcher();
    await write("a_Race1.txt", "half", AFTER);
    await watcher.poll();
    await write("a_Race1.txt", "half and the rest", AFTER);
    await watcher.poll();
    expect(received).toEqual([]);

    await watcher.poll();
    expect(received[0].content).toBe("half and the rest");
  });

  it("ignores empty files until they have content", async () => {
    const watcher = createWatcher();
    await write("a_Race1.txt", "", AFTER);
    await watcher.poll();
    await watcher.poll();
    expect(received).toEqual([]);
  });

  it("ignores older races, other sessions and other files", async () => {
    const watcher = createWatcher();
    await write("old_Race1.txt", "old", BEFORE);
    await write("a_Qualify.txt", "quali", AFTER);
    await write("a_Race1_fix.txt", "made by Fix Qualy Times", AFTER);
    await write("notes.txt", "notes", AFTER);
    await watcher.poll();
    await watcher.poll();
    expect(received).toEqual([]);
  });

  it("reports several races in file name order", async () => {
    const watcher = createWatcher();
    await write("2026_12_25_23_00_00_Race2.txt", "second", AFTER);
    await write("2026_12_25_22_30_00_Race1.json", "first", AFTER);
    await watcher.poll();
    await watcher.poll();
    expect(received.map((file) => file.content)).toEqual(["first", "second"]);
  });

  it("reports nothing after it is stopped", async () => {
    const watcher = createWatcher();
    await write("a_Race1.txt", "result", AFTER);
    await watcher.poll();
    watcher.stop();
    await watcher.poll();
    expect(received).toEqual([]);
  });

  it("reports a missing folder once and recovers when it is back", async () => {
    const watcher = createWatcher();
    await rm(directory, { recursive: true });
    await watcher.poll();
    await watcher.poll();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("ENOENT");

    await mkdir(directory);
    await write("a_Race1.txt", "result", AFTER);
    await watcher.poll();
    await watcher.poll();
    expect(received).toHaveLength(1);
  });

  it("does not let a locked file block the others", async () => {
    const watcher = createWatcher();
    await write("a_Race1.txt", "locked", AFTER);
    await write("b_Race1.txt", "result", AFTER);
    vi.mocked(readFile).mockRejectedValueOnce(new Error("EBUSY"));
    await watcher.poll();
    await watcher.poll();
    expect(received.map((file) => file.fileName)).toEqual(["b_Race1.txt"]);
    expect(errors).toEqual(["EBUSY"]);

    // The locked file is not lost: it arrives as soon as it can be read
    await watcher.poll();
    expect(received.map((file) => file.fileName)).toEqual(["b_Race1.txt", "a_Race1.txt"]);
  });

  it("polls on its own after start", async () => {
    const watcher = createWatcher();
    await write("a_Race1.txt", "result", AFTER);
    watcher.start(10);
    await vi.waitFor(() => expect(received).toHaveLength(1));
    watcher.stop();
  });
});
