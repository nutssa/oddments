import type { CartItem, Order, Product } from "../shared/shop.ts";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok)
    throw new ApiError(
      response.status,
      data.code || "UNKNOWN",
      data.message || "Something went wrong.",
    );
  return data as T;
}
export const fetchProducts = () => request<Product[]>("/api/products");
export const checkout = (items: CartItem[], requestId: string) =>
  request<Order>("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items, requestId }),
  });
export const fetchOrder = (id: string) =>
  request<Order>(`/api/orders/${encodeURIComponent(id)}`);
