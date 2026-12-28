import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Note } from "./types";

interface ReadMateDB extends DBSchema {
  notes: { key: string; value: Note; indexes: { updatedAt: number } };
}

let connection: Promise<IDBPDatabase<ReadMateDB>> | null = null;

function open() {
  connection ??= openDB<ReadMateDB>("readmate", 1, {
    upgrade(db) {
      db.createObjectStore("notes", { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
    },
  });
  return connection;
}

export async function listNotes(): Promise<Note[]> {
  return (await (await open()).getAllFromIndex("notes", "updatedAt")).reverse();
}

export async function putNote(note: Note) {
  await (await open()).put("notes", note);
}

export async function removeNote(id: string) {
  await (await open()).delete("notes", id);
}
