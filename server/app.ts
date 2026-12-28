import express, { type ErrorRequestHandler } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { createOrder, getProducts, getOrder, ShopError } from "./store.ts";

const itemSchema = z
  .object({
    productId: z.string().min(1).max(80),
    quantity: z.number().int().min(1).max(99),
  })
  .strict();

const orderSchema = z
  .object({
    requestId: z.uuid(),
    items: z
      .array(itemSchema)
      .min(1)
      .max(50)
      .refine(
        (items) =>
          new Set(items.map((item) => item.productId)).size === items.length,
        { message: "Duplicate products are not allowed." },
      ),
  })
  .strict();

export function makeApp(db: DatabaseSync, staticDir?: string) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.get("/api/health", (_req, res) => {
    db.prepare("SELECT 1").get();
    res.json({ status: "ok" });
  });
  app.get("/api/products", (_req, res) => res.json(getProducts(db)));
  app.post("/api/orders", (req, res) => {
    const parsed = orderSchema.safeParse(req.body);
    if (!parsed.success)
      throw new ShopError(
        400,
        "INVALID_CART",
        "Please check the items in your bag.",
        parsed.error.issues,
      );
    const result = createOrder(db, parsed.data.items, parsed.data.requestId);
    res.status(result.replay ? 200 : 201).json(result.order);
  });
  app.get("/api/orders/:id", (req, res) => {
    if (!z.uuid().safeParse(req.params.id).success)
      throw new ShopError(404, "ORDER_NOT_FOUND", "Order not found.");
    const order = getOrder(db, req.params.id);
    if (!order) throw new ShopError(404, "ORDER_NOT_FOUND", "Order not found.");
    res.json(order);
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({ code: "NOT_FOUND", message: "Endpoint not found." }),
  );
  if (staticDir) {
    app.use(express.static(staticDir));
    app.get("/", (_req, res) =>
      res.sendFile("index.html", { root: staticDir }),
    );
  }
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ShopError) {
      res
        .status(error.status)
        .json({
          code: error.code,
          message: error.message,
          details: error.details,
        });
    } else if (error instanceof SyntaxError && "body" in error) {
      res
        .status(400)
        .json({
          code: "INVALID_JSON",
          message: "The request is not valid JSON.",
        });
    } else if (error?.type === "entity.too.large") {
      res
        .status(413)
        .json({ code: "TOO_LARGE", message: "The request is too large." });
    } else if (error?.errcode === 5 || error?.errcode === 6) {
      res
        .status(503)
        .json({
          code: "STORE_BUSY",
          message: "The shop is busy. Please retry your order.",
        });
    } else {
      console.error(error);
      res
        .status(500)
        .json({
          code: "INTERNAL_ERROR",
          message: "Something went wrong. Please try again.",
        });
    }
  };
  app.use(errors);
  return app;
}
