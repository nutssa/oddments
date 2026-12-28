import { resolve } from "node:path";
import { openDatabase } from "./database.ts";
import { makeApp } from "./app.ts";

const db = openDatabase(process.env.DB_PATH || resolve("data/oddments.sqlite"));
const port = Number(process.env.PORT || 3001);
const app = makeApp(
  db,
  process.env.NODE_ENV === "production" || process.argv.includes("--serve")
    ? resolve("dist")
    : undefined,
);
const server = app.listen(port, "0.0.0.0", () =>
  console.log(`Oddments listening on http://localhost:${port}`),
);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () =>
    server.close(() => {
      db.close();
      process.exit(0);
    }),
  );
}
