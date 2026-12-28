import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, Check, ShoppingBag } from "lucide-react";
import {
  calculateTotals,
  type CartItem,
  type Order,
  type Product,
} from "../shared/shop.ts";
import { ApiError, checkout, fetchOrder, fetchProducts } from "./api.ts";
import { Collection } from "./Collection.tsx";
import { BagDrawer } from "./BagDrawer.tsx";
import {
  checkoutRequest,
  pendingCheckoutRequest,
  clearCheckoutRequest,
  readCart,
  writeCart,
} from "./cart.ts";

type LastOrder = { id: string };
const LAST_KEY = "oddments.last-order.v1";
function readLastOrder(): LastOrder | null {
  try {
    const order = JSON.parse(localStorage.getItem(LAST_KEY) || "null");
    return order && typeof order.id === "string" ? { id: order.id } : null;
  } catch {
    return null;
  }
}
function saveLastOrder(order: Order) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ id: order.id }));
  } catch {
    /* optional convenience */
  }
}

function Wordmark() {
  return (
    <span className="wordmark">
      oddments<span className="wordmark-dot">.</span>
    </span>
  );
}

export function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [cart, setCart] = useState<CartItem[]>(readCart);
  const [bagOpen, setBagOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [receipt, setReceipt] = useState<Order | null>(null);
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(readLastOrder);
  const [announcement, setAnnouncement] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const bagTrigger = useRef<HTMLButtonElement>(null);
  const checkoutBusy = useRef(false);
  const catalogRequest = useRef(0);

  const loadProducts = useCallback(async () => {
    const request = ++catalogRequest.current;
    setCatalogError("");
    try {
      const next = await fetchProducts();
      if (request === catalogRequest.current) setProducts(next);
    } catch {
      if (request === catalogRequest.current)
        setCatalogError(
          "The collection could not be loaded. Please try again.",
        );
    } finally {
      if (request === catalogRequest.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);
  useEffect(() => {
    writeCart(cart);
  }, [cart]);
  useEffect(() => {
    if (!announcement) return;
    const timer = window.setTimeout(() => setAnnouncement(""), 2400);
    return () => window.clearTimeout(timer);
  }, [announcement]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (bagOpen && !element.open) {
      element.showModal();
      document.body.style.overflow = "hidden";
    } else if (!bagOpen && element.open) {
      element.close();
      document.body.style.overflow = "";
      bagTrigger.current?.focus();
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [bagOpen]);

  const byId = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartLines = cart.flatMap((item) => {
    const product = byId.get(item.productId);
    return product
      ? [{ ...item, product, priceCents: product.priceCents }]
      : [];
  });
  const totals = calculateTotals(cartLines);
  const missing = cart.filter((item) => !byId.has(item.productId));
  const invalid =
    missing.length > 0 ||
    cartLines.some((line) => line.quantity > line.product.stock);
  // An uncertain request may already have consumed the last unit. Let the server replay it.
  const retrying = !!pendingCheckoutRequest(cart);
  const canCheckout =
    !!cart.length && !loading && !catalogError && (!invalid || retrying);

  function setQuantity(productId: string, quantity: number) {
    const product = byId.get(productId);
    if (quantity > 0 && (!product || quantity > product.stock || quantity > 99))
      return;
    setCheckoutError("");
    setCart((items) =>
      quantity === 0
        ? items.filter((item) => item.productId !== productId)
        : items.some((item) => item.productId === productId)
          ? items.map((item) =>
              item.productId === productId ? { ...item, quantity } : item,
            )
          : [...items, { productId, quantity }],
    );
    clearCheckoutRequest();
  }

  function add(product: Product) {
    const current =
      cart.find((item) => item.productId === product.id)?.quantity || 0;
    if (current < product.stock) {
      setQuantity(product.id, current + 1);
      setAnnouncement(`${product.name} added to your bag`);
    }
  }

  function openBag() {
    setReceipt(null);
    setCheckoutError("");
    setBagOpen(true);
    void loadProducts();
  }
  function closeBag() {
    if (!checkoutBusy.current) setBagOpen(false);
  }

  async function placeOrder() {
    if (!canCheckout || checkoutBusy.current) return;
    checkoutBusy.current = true;
    setPending(true);
    setCheckoutError("");
    const requestId = checkoutRequest(cart);
    try {
      const order = await checkout(cart, requestId);
      setReceipt(order);
      saveLastOrder(order);
      setLastOrder({ id: order.id });
      writeCart([]);
      setCart([]);
      clearCheckoutRequest();
      void loadProducts();
    } catch (error) {
      setCheckoutError(
        error instanceof ApiError
          ? error.message
          : "We did not get a response. Retry with the same bag so your order won’t be duplicated.",
      );
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        // A known rejection did not place the order; the next attempt can use a new ID.
        clearCheckoutRequest();
        if (error.code === "INSUFFICIENT_STOCK") void loadProducts();
      }
    } finally {
      checkoutBusy.current = false;
      setPending(false);
    }
  }

  async function showLastOrder() {
    if (!lastOrder) return;
    setCheckoutError("");
    setReceipt(null);
    setBagOpen(true);
    setPending(true);
    checkoutBusy.current = true;
    try {
      setReceipt(await fetchOrder(lastOrder.id));
    } catch {
      setCheckoutError(
        "The last order could not be found. Your bag is still available.",
      );
    } finally {
      checkoutBusy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <div className="site-shell">
        <header className="site-header">
          <a className="home-link" href="#" aria-label="Oddments home">
            <Wordmark />
          </a>
          <nav aria-label="Main navigation">
            <a href="#collection">The collection</a>
          </nav>
          <div className="header-actions">
            {lastOrder && (
              <button
                className="order-link"
                onClick={() => void showLastOrder()}
              >
                Last order
              </button>
            )}
            <button
              className="bag-button"
              aria-label={`Bag (${count} items)`}
              ref={bagTrigger}
              onClick={openBag}
            >
              <ShoppingBag size={19} strokeWidth={1.8} />
              <span>Bag</span>
              <span className="bag-count">{count}</span>
            </button>
          </div>
        </header>

        <main>
          <section className="hero">
            <div className="hero-copy">
              <p className="hero-eyebrow">
                <span /> For the everyday
              </p>
              <h1>
                Little things.
                <br />
                <em>Big feelings.</em>
              </h1>
              <p>
                Objects with a little personality, for days that could use some.
              </p>
              <a href="#collection" className="hero-link">
                Explore the collection{" "}
                <ArrowDownRight size={21} strokeWidth={1.8} />
              </a>
              <span className="hero-decoration" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="hero-photo">
              <img
                src="/hero.webp"
                width="900"
                height="600"
                alt="A blue ceramic mug, red candle and playful design objects on a sunny table"
                fetchPriority="high"
              />
            </div>
          </section>
          <Collection
            products={products}
            cart={cart}
            loading={loading}
            error={catalogError}
            onRetry={() => {
              setLoading(true);
              void loadProducts();
            }}
            onAdd={add}
          />
        </main>
        <footer className="footer">
          <div>
            <Wordmark />
            <p>Little things for ordinary days.</p>
          </div>
          <p>Free shipping on orders of $65 or more.</p>
          <span>Demo shop · USD</span>
        </footer>
      </div>

      <div
        className={announcement ? "toast visible" : "toast"}
        role="status"
        aria-live="polite"
      >
        {announcement && (
          <>
            <Check size={18} />
            {announcement}
          </>
        )}
      </div>
      <BagDrawer
        dialogRef={dialog}
        receipt={receipt}
        count={count}
        totals={totals}
        cartLines={cartLines}
        missing={missing}
        pending={pending}
        canCheckout={canCheckout}
        retrying={retrying}
        error={checkoutError}
        onClose={closeBag}
        onQuantityChange={setQuantity}
        onPlaceOrder={() => void placeOrder()}
      />
    </>
  );
}
