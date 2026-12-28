export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  image: string;
  color: string;
  priceCents: number;
  stock: number;
}
export interface CartItem {
  productId: string;
  quantity: number;
}
export interface OrderLine {
  productId: string;
  name: string;
  priceCents: number;
  quantity: number;
}
export interface Totals {
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
}
export interface Order extends Totals {
  id: string;
  status: "placed";
  createdAt: string;
  items: OrderLine[];
}
export const FREE_SHIPPING_CENTS = 6500;
export const SHIPPING_CENTS = 450;
export function calculateTotals(
  lines: Pick<OrderLine, "priceCents" | "quantity">[],
): Totals {
  const subtotalCents = lines.reduce(
    (sum, item) => sum + item.priceCents * item.quantity,
    0,
  );
  const shippingCents =
    subtotalCents === 0 || subtotalCents >= FREE_SHIPPING_CENTS
      ? 0
      : SHIPPING_CENTS;
  return {
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
  };
}
export function formatPrice(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}
