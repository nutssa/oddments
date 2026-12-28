import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import request from "supertest";
import { openDatabase } from "../server/database.ts";
import { makeApp } from "../server/app.ts";
import { calculateTotals } from "../shared/shop.ts";

const valid = (quantity = 1, productId = "loop-mug") => ({
  requestId: randomUUID(),
  items: [{ productId, quantity }],
});
function fixture() {
  const db = openDatabase(":memory:");
  return { db, api: request(makeApp(db)), close: () => db.close() };
}

test("totals use integer cents with exactly the advertised shipping threshold", () => {
  assert.deepEqual(calculateTotals([]), {
    subtotalCents: 0,
    shippingCents: 0,
    totalCents: 0,
  });
  assert.deepEqual(calculateTotals([{ priceCents: 6499, quantity: 1 }]), {
    subtotalCents: 6499,
    shippingCents: 450,
    totalCents: 6949,
  });
  assert.deepEqual(calculateTotals([{ priceCents: 6500, quantity: 1 }]), {
    subtotalCents: 6500,
    shippingCents: 0,
    totalCents: 6500,
  });
});

test("catalog seeded with six products and nonnegative inventory", async () => {
  const f = fixture();
  try {
    const response = await f.api.get("/api/products").expect(200);
    assert.equal(response.body.length, 6);
    assert(
      response.body.every(
        (p: { stock: number; priceCents: number }) =>
          p.stock >= 0 && p.priceCents > 0,
      ),
    );
  } finally {
    f.close();
  }
});

test("places an order, calculates server-side totals, persists lines and reduces stock", async () => {
  const f = fixture();
  try {
    const payload = {
      requestId: randomUUID(),
      items: [
        { productId: "loop-mug", quantity: 2 },
        { productId: "daisy-dish", quantity: 1 },
      ],
    };
    const { body: order } = await f.api
      .post("/api/orders")
      .send(payload)
      .expect(201);
    assert.equal(order.subtotalCents, 7200);
    assert.equal(order.shippingCents, 0);
    assert.equal(order.totalCents, 7200);
    assert.equal(order.status, "placed");
    assert.equal(order.items.length, 2);
    const receipt = await f.api.get(`/api/orders/${order.id}`).expect(200);
    assert.deepEqual(receipt.body, order);
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("loop-mug")
        ?.stock,
      10,
    );
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("daisy-dish")
        ?.stock,
      2,
    );
    f.db
      .prepare("UPDATE products SET price_cents = 9999 WHERE id = ?")
      .run("loop-mug");
    const saved = await f.api.get(`/api/orders/${order.id}`).expect(200);
    assert.deepEqual(
      saved.body,
      order,
      "historical prices must remain unchanged",
    );
  } finally {
    f.close();
  }
});

test("rejects invalid, empty, duplicate and tampered carts", async () => {
  const f = fixture();
  try {
    for (const body of [
      { requestId: randomUUID(), items: [] },
      valid(0),
      valid(-1),
      valid(1.5),
      valid(100),
      valid(1, "missing"),
      {
        requestId: randomUUID(),
        items: [{ productId: "loop-mug", quantity: 1, priceCents: 1 }],
      },
      { ...valid(), totalCents: 1 },
      {
        requestId: randomUUID(),
        items: [
          { productId: "loop-mug", quantity: 1 },
          { productId: "loop-mug", quantity: 1 },
        ],
      },
      { ...valid(), requestId: "not-a-uuid" },
    ])
      await f.api.post("/api/orders").send(body).expect(400);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM orders").get()?.n, 0);
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("loop-mug")
        ?.stock,
      12,
    );
  } finally {
    f.close();
  }
});

test("stock failure rolls back the entire checkout", async () => {
  const f = fixture();
  try {
    await f.api
      .post("/api/orders")
      .send({
        requestId: randomUUID(),
        items: [
          { productId: "loop-mug", quantity: 1 },
          { productId: "daisy-dish", quantity: 4 },
        ],
      })
      .expect(409);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM orders").get()?.n, 0);
    assert.equal(
      f.db.prepare("SELECT COUNT(*) AS n FROM order_items").get()?.n,
      0,
    );
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("loop-mug")
        ?.stock,
      12,
    );
  } finally {
    f.close();
  }
});

test("retries are idempotent and reusing a key for a different cart is rejected", async () => {
  const f = fixture();
  try {
    const payload = valid(2);
    const first = await f.api.post("/api/orders").send(payload).expect(201);
    const retry = await f.api.post("/api/orders").send(payload).expect(200);
    assert.deepEqual(retry.body, first.body);
    await f.api
      .post("/api/orders")
      .send({ ...payload, items: [{ productId: "loop-mug", quantity: 3 }] })
      .expect(409);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM orders").get()?.n, 1);
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("loop-mug")
        ?.stock,
      10,
    );
  } finally {
    f.close();
  }
});

test("unknown order is handled safely", async () => {
  const f = fixture();
  try {
    await f.api.get(`/api/orders/${randomUUID()}`).expect(404);
    await f.api.get("/api/orders/invalid").expect(404);
  } finally {
    f.close();
  }
});

test("migrations are safe to rerun and orders survive reopening the database", async () => {
  const dir = mkdtempSync(join(tmpdir(), "oddments-persist-"));
  const path = join(dir, "shop.sqlite");
  const db = openDatabase(path);
  try {
    const { body } = await request(makeApp(db))
      .post("/api/orders")
      .send(valid())
      .expect(201);
    db.close();
    const reopened = openDatabase(path);
    try {
      await request(makeApp(reopened))
        .get(`/api/orders/${body.id}`)
        .expect(200);
      assert.equal(
        reopened.prepare("SELECT COUNT(*) AS n FROM products").get()?.n,
        6,
      );
      assert.equal(
        reopened
          .prepare("SELECT stock FROM products WHERE id = ?")
          .get("loop-mug")?.stock,
        11,
      );
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("independent database connections competing for the last unit cannot oversell", async () => {
  const dir = mkdtempSync(join(tmpdir(), "oddments-race-"));
  const path = join(dir, "shop.sqlite");
  const setup = openDatabase(path);
  setup.prepare("UPDATE products SET stock = 1 WHERE id = ?").run("daisy-dish");
  setup.close();
  const signal = new SharedArrayBuffer(4);
  const workerCode = `
    const { parentPort, workerData } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const { randomUUID } = require('node:crypto');
    const db = new DatabaseSync(workerData.path);
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    const flag = new Int32Array(workerData.signal);
    (async () => {
      const { register } = await import('tsx/esm/api');
      const unregister = register();
      const { createOrder } = await import(workerData.storeUrl);
      parentPort.postMessage('ready');
      Atomics.wait(flag, 0, 0, 5000);
      try { createOrder(db, [{ productId: 'daisy-dish', quantity: 1 }], randomUUID()); parentPort.postMessage('placed'); }
      catch (e) { parentPort.postMessage(e.code); }
      finally { unregister(); db.close(); }
    })().catch(e => { throw e; });
  `;
  let ready = 0;
  const workers: Worker[] = [];
  try {
    const results = await Promise.all(
      [0, 1].map(
        () =>
          new Promise<string>((resolve, reject) => {
            const worker = new Worker(workerCode, {
              eval: true,
              workerData: {
                path,
                signal,
                storeUrl: new URL("../server/store.ts", import.meta.url).href,
              },
            });
            workers.push(worker);
            worker.on("message", (message: string) => {
              if (message === "ready") {
                if (++ready === 2) {
                  Atomics.store(new Int32Array(signal), 0, 1);
                  Atomics.notify(new Int32Array(signal), 0);
                }
              } else resolve(message);
            });
            worker.on("error", reject);
            worker.on("exit", (code) => {
              if (code !== 0) reject(new Error(`worker exited ${code}`));
            });
          }),
      ),
    );
    assert.deepEqual(results.sort(), ["INSUFFICIENT_STOCK", "placed"]);
    const db = openDatabase(path);
    try {
      assert.equal(
        db.prepare("SELECT stock FROM products WHERE id = ?").get("daisy-dish")
          ?.stock,
        0,
      );
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders").get()?.n, 1);
    } finally {
      db.close();
    }
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a database failure after stock decrement rolls back stock, order and lines", async () => {
  const f = fixture();
  try {
    f.db.exec(`CREATE TRIGGER simulate_failure BEFORE INSERT ON order_items
      WHEN NEW.product_id = 'loop-mug'
      BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;`);
    // The other product is processed first, making this a partial-write scenario.
    const { createOrder } = await import("../server/store.ts");
    assert.throws(
      () =>
        createOrder(
          f.db,
          [
            { productId: "daisy-dish", quantity: 1 },
            { productId: "loop-mug", quantity: 1 },
          ],
          randomUUID(),
        ),
      /simulated write failure/,
    );
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM orders").get()?.n, 0);
    assert.equal(
      f.db.prepare("SELECT COUNT(*) AS n FROM order_items").get()?.n,
      0,
    );
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("loop-mug")
        ?.stock,
      12,
    );
    assert.equal(
      f.db.prepare("SELECT stock FROM products WHERE id = ?").get("daisy-dish")
        ?.stock,
      3,
    );
  } finally {
    f.close();
  }
});
