import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Solution } from "./solver/schema";

/** A solved whiteboard. `question` can differ from the note when the student fixed a scanning mistake. */
export interface SavedSolution {
  key: string;
  noteId: string;
  question: string;
  solution: Solution;
}

interface SolutionsDB extends DBSchema {
  solutions: { key: string; value: SavedSolution };
}

// A database of its own, so the notes library is never touched by an upgrade.
let connection: Promise<IDBPDatabase<SolutionsDB>> | null = null;
const open = () =>
  (connection ??= openDB<SolutionsDB>("readmate-solutions", 1, {
    upgrade(db) {
      db.createObjectStore("solutions", { keyPath: "key" });
    },
  }));

export const solutionKey = (noteId: string, lang: string, original: string) =>
  `${noteId}|${lang}|${original.replace(/\s+/g, " ").trim()}`;

export async function getSolution(key: string): Promise<SavedSolution | undefined> {
  return (await open()).get("solutions", key);
}

export async function saveSolution(entry: SavedSolution) {
  await (await open()).put("solutions", entry);
}

/** Removes solutions of deleted notes. Runs at startup, so undoing a delete keeps them. */
export async function pruneSolutions(noteIds: string[]) {
  const db = await open();
  const keep = new Set(noteIds);
  for (const entry of await db.getAll("solutions"))
    if (!keep.has(entry.noteId)) await db.delete("solutions", entry.key);
}
