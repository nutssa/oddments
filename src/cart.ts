import type { CartItem } from "../shared/shop.ts";

const CART_KEY = "oddments.cart.v1";
const PENDING_KEY = "oddments.pending.v1";
let sessionPending: { id: string; fingerprint: string } | null = null;
export function readCart(): CartItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    return value
      .filter((item): item is CartItem => {
        if (
          !item ||
          typeof item.productId !== "string" ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 99 ||
          seen.has(item.productId)
        )
          return false;
        seen.add(item.productId);
        return true;
      })
      .slice(0, 50);
  } catch {
    return [];
  }
}
export function writeCart(items: CartItem[]) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  } catch {
    /* still usable in this session */
  }
}
function cartFingerprint(items: CartItem[]) {
  return JSON.stringify(
    [...items].sort((a, b) => a.productId.localeCompare(b.productId)),
  );
}

export function pendingCheckoutRequest(items: CartItem[]): string | null {
  const fingerprint = cartFingerprint(items);
  if (sessionPending?.fingerprint === fingerprint) return sessionPending.id;
  try {
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    if (
      pending?.fingerprint === fingerprint &&
      typeof pending?.id === "string"
    ) {
      return pending.id;
    }
  } catch {
    // The bag can still be used when browser storage is unavailable.
  }
  return null;
}

export function checkoutRequest(items: CartItem[]) {
  const fingerprint = cartFingerprint(items);
  const previous = pendingCheckoutRequest(items);
  if (previous) {
    sessionPending = { id: previous, fingerprint };
    return previous;
  }
  const id = crypto.randomUUID();
  sessionPending = { id, fingerprint };
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ id, fingerprint }));
  } catch {
    /* session only */
  }
  return id;
}
export function clearCheckoutRequest() {
  sessionPending = null;
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* no storage access */
  }
}
