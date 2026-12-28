import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export function openDatabase(filename: string) {
  if (filename !== ":memory:")
    mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  if (filename !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync) {
  const folder = fileURLToPath(new URL("../migrations/", import.meta.url));
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY) STRICT",
    );
    const applied = new Set(
      db
        .prepare("SELECT name FROM schema_migrations")
        .all()
        .map((row) => row.name),
    );
    for (const name of readdirSync(folder)
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      if (applied.has(name)) continue;
      db.exec(readFileSync(`${folder}/${name}`, "utf8"));
      db.prepare("INSERT INTO schema_migrations (name) VALUES (?)").run(name);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
