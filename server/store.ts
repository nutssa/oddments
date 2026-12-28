import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  calculateTotals,
  type CartItem,
  type Order,
  type OrderLine,
  type Product,
} from "../shared/shop.ts";

export class ShopError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

const productColumns =
  "id, name, description, category, image, color, price_cents AS priceCents, stock";

export function getProducts(db: DatabaseSync): Product[] {
  return db
    .prepare(`SELECT ${productColumns} FROM products ORDER BY rowid`)
    .all() as unknown as Product[];
}

export function getOrder(db: DatabaseSync, orderId: string): Order | null {
  const header = db
    .prepare(
      `
    SELECT id, status, subtotal_cents AS subtotalCents, shipping_cents AS shippingCents,
           total_cents AS totalCents, created_at AS createdAt FROM orders WHERE id = ?
  `,
    )
    .get(orderId);
  if (!header) return null;
  const items = db
    .prepare(
      `
    SELECT product_id AS productId, product_name AS name, unit_price_cents AS priceCents, quantity
    FROM order_items WHERE order_id = ? ORDER BY product_id
  `,
    )
    .all(orderId) as unknown as OrderLine[];
  return { ...header, items } as unknown as Order;
}

export function createOrder(
  db: DatabaseSync,
  items: CartItem[],
  requestId: string,
) {
  // A stable fingerprint means a lost response can be retried without a second order.
  const sorted = [...items].sort((a, b) =>
    a.productId.localeCompare(b.productId),
  );
  const fingerprint = JSON.stringify(sorted);
  // A write lock is acquired before stock is read, including across independent processes.
  db.exec("BEGIN IMMEDIATE");
  try {
    const previous = db
      .prepare("SELECT id, cart_fingerprint FROM orders WHERE request_id = ?")
      .get(requestId);
    if (previous) {
      if (previous.cart_fingerprint !== fingerprint) {
        throw new ShopError(
          409,
          "REQUEST_REUSED",
          "This checkout request belongs to a different cart.",
        );
      }
      const order = getOrder(db, String(previous.id))!;
      db.exec("COMMIT");
      return { order, replay: true };
    }
    const lines: OrderLine[] = [];
    for (const item of sorted) {
      const product = db
        .prepare(`SELECT ${productColumns} FROM products WHERE id = ?`)
        .get(item.productId) as unknown as Product | undefined;
      if (!product)
        throw new ShopError(
          400,
          "UNKNOWN_PRODUCT",
          "A product in your bag no longer exists.",
          { productId: item.productId },
        );
      if (product.stock < item.quantity) {
        throw new ShopError(
          409,
          "INSUFFICIENT_STOCK",
          `Only ${product.stock} of ${product.name} are available.`,
          {
            productId: product.id,
            available: product.stock,
          },
        );
      }
      // The price is always taken from the database, never from the client.
      lines.push({
        productId: product.id,
        name: product.name,
        priceCents: product.priceCents,
        quantity: item.quantity,
      });
    }
    const totals = calculateTotals(lines);
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare(
      `
      INSERT INTO orders (id, request_id, cart_fingerprint, status, subtotal_cents, shipping_cents, total_cents, created_at)
      VALUES (?, ?, ?, 'placed', ?, ?, ?, ?)
    `,
    ).run(
      id,
      requestId,
      fingerprint,
      totals.subtotalCents,
      totals.shippingCents,
      totals.totalCents,
      createdAt,
    );

    const decrement = db.prepare(
      "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?",
    );
    const insert = db.prepare(
      "INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?)",
    );
    for (const line of lines) {
      if (
        decrement.run(line.quantity, line.productId, line.quantity).changes !==
        1
      ) {
        throw new ShopError(
          409,
          "INSUFFICIENT_STOCK",
          "Stock changed during checkout. Please try again.",
        );
      }
      insert.run(id, line.productId, line.name, line.priceCents, line.quantity);
    }
    const order: Order = {
      id,
      status: "placed",
      createdAt,
      items: lines,
      ...totals,
    };
    db.exec("COMMIT");
    return { order, replay: false };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
