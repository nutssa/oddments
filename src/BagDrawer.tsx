import type { RefObject } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  ShoppingBag,
  X,
} from "lucide-react";
import {
  formatPrice,
  FREE_SHIPPING_CENTS,
  type CartItem,
  type Order,
  type Product,
  type Totals,
} from "../shared/shop.ts";

export type BagLine = CartItem & { product: Product; priceCents: number };

function Receipt({ order, onClose }: { order: Order; onClose: () => void }) {
  return (
    <div className="receipt">
      <div className="receipt-top">
        <div className="receipt-icon">
          <Check size={27} strokeWidth={2.2} />
        </div>
        <p className="eyebrow">Order placed</p>
        <h2 id="bag-title">It's yours!</h2>
        <p>Your little things have found a new home.</p>
      </div>
      <div className="receipt-details">
        <div className="receipt-meta">
          <span>Order reference</span>
          <span className="order-id">{order.id}</span>
        </div>
        <div className="receipt-meta">
          <span>Date</span>
          <span>
            {new Date(order.createdAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </span>
        </div>
        <div className="receipt-meta">
          <span>Status</span>
          <span className="status">
            <span /> Placed
          </span>
        </div>
        <hr />
        {order.items.map((item) => (
          <div className="receipt-line" key={item.productId}>
            <span>
              {item.name} <small>× {item.quantity}</small>
            </span>
            <span>{formatPrice(item.priceCents * item.quantity)}</span>
          </div>
        ))}
        <hr />
        <div className="receipt-line">
          <span>Subtotal</span>
          <span>{formatPrice(order.subtotalCents)}</span>
        </div>
        <div className="receipt-line">
          <span>Shipping</span>
          <span>
            {order.shippingCents ? formatPrice(order.shippingCents) : "Free"}
          </span>
        </div>
        <div className="receipt-line total">
          <span>Total</span>
          <span>{formatPrice(order.totalCents)}</span>
        </div>
      </div>
      <button className="primary-button" onClick={onClose}>
        Back to the collection <ArrowRight size={18} />
      </button>
      <p className="demo-note">Demo checkout · no payment was taken.</p>
    </div>
  );
}

type BagDrawerProps = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  receipt: Order | null;
  count: number;
  totals: Totals;
  cartLines: BagLine[];
  missing: CartItem[];
  pending: boolean;
  canCheckout: boolean;
  retrying: boolean;
  error: string;
  onClose: () => void;
  onQuantityChange: (productId: string, quantity: number) => void;
  onPlaceOrder: () => void;
};

export function BagDrawer({
  dialogRef,
  receipt,
  count,
  totals,
  cartLines,
  missing,
  pending,
  canCheckout,
  retrying,
  error,
  onClose,
  onQuantityChange,
  onPlaceOrder,
}: BagDrawerProps) {
  const remaining = Math.max(0, FREE_SHIPPING_CENTS - totals.subtotalCents);
  return (
    <dialog
      className="bag-dialog"
      ref={dialogRef}
      aria-labelledby="bag-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="bag-panel">
        {receipt ? (
          <>
            <button
              className="dialog-close receipt-close"
              aria-label="Close receipt"
              onClick={onClose}
            >
              <X size={23} />
            </button>
            <Receipt order={receipt} onClose={onClose} />
          </>
        ) : (
          <>
            <header className="bag-header">
              <div>
                <p className="eyebrow">Your collection</p>
                <h2 id="bag-title">
                  In the bag <span>({count})</span>
                </h2>
              </div>
              <button
                className="dialog-close"
                aria-label="Close bag"
                onClick={onClose}
                disabled={pending}
              >
                <X size={23} />
              </button>
            </header>
            {count === 0 ? (
              <div className="empty-bag">
                <div className="empty-icon">
                  <ShoppingBag size={47} strokeWidth={1.2} />
                </div>
                <h3>Nothing tucked away yet.</h3>
                <p>Find something that feels like you.</p>
                <button
                  className="primary-button"
                  onClick={onClose}
                  disabled={pending}
                >
                  <ArrowLeft size={18} /> Explore the collection
                </button>
              </div>
            ) : (
              <>
                <div className="shipping-message">
                  <p>
                    {remaining > 0 ? (
                      <>{formatPrice(remaining)} away from free shipping</>
                    ) : (
                      <>Good news — shipping is on us!</>
                    )}
                  </p>
                  <div
                    className="progress"
                    role="progressbar"
                    aria-label="Free shipping progress"
                    aria-valuemin={0}
                    aria-valuemax={FREE_SHIPPING_CENTS}
                    aria-valuenow={Math.min(
                      totals.subtotalCents,
                      FREE_SHIPPING_CENTS,
                    )}
                  >
                    <span
                      style={{
                        width: `${Math.min(100, (totals.subtotalCents / FREE_SHIPPING_CENTS) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="bag-items">
                  {cartLines.map((line) => (
                    <article className="bag-item" key={line.productId}>
                      <img
                        src={line.product.image}
                        alt=""
                        width="88"
                        height="88"
                      />
                      <div className="bag-item-info">
                        <div className="bag-item-title">
                          <h3>{line.product.name}</h3>
                          <strong>
                            {formatPrice(
                              line.product.priceCents * line.quantity,
                            )}
                          </strong>
                        </div>
                        <p className="unit-price">
                          {formatPrice(line.product.priceCents)} each
                        </p>
                        <div className="bag-item-bottom">
                          <div className="quantity">
                            <button
                              aria-label={`Decrease ${line.product.name} quantity`}
                              disabled={pending || line.quantity <= 1}
                              onClick={() =>
                                onQuantityChange(
                                  line.productId,
                                  line.quantity - 1,
                                )
                              }
                            >
                              <Minus size={15} />
                            </button>
                            <span aria-label={`Quantity ${line.quantity}`}>
                              {line.quantity}
                            </span>
                            <button
                              aria-label={`Increase ${line.product.name} quantity`}
                              disabled={
                                pending ||
                                line.quantity >= line.product.stock ||
                                line.quantity >= 99
                              }
                              onClick={() =>
                                onQuantityChange(
                                  line.productId,
                                  line.quantity + 1,
                                )
                              }
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                          <button
                            className="remove-button"
                            disabled={pending}
                            onClick={() => onQuantityChange(line.productId, 0)}
                            aria-label={`Remove ${line.product.name}`}
                          >
                            Remove
                          </button>
                        </div>
                        {line.quantity > line.product.stock && (
                          <div className="stock-warning" role="alert">
                            {line.product.stock} available.{" "}
                            <button
                              disabled={pending}
                              onClick={() =>
                                onQuantityChange(
                                  line.productId,
                                  line.product.stock,
                                )
                              }
                            >
                              {line.product.stock === 0
                                ? "Remove"
                                : "Adjust quantity"}
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                  {missing.map((item) => (
                    <div className="missing-item" key={item.productId}>
                      Item unavailable{" "}
                      <button
                        onClick={() => onQuantityChange(item.productId, 0)}
                        disabled={pending}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <div className="bag-summary">
                  {retrying && !pending && (
                    <p className="demo-note" role="status">
                      Your last checkout may have completed. Retry with the same
                      bag to avoid placing another order.
                    </p>
                  )}
                  <div className="summary-line">
                    <span>Subtotal</span>
                    <span>{formatPrice(totals.subtotalCents)}</span>
                  </div>
                  <div className="summary-line">
                    <span>Shipping</span>
                    <span>
                      {totals.shippingCents
                        ? formatPrice(totals.shippingCents)
                        : "Free"}
                    </span>
                  </div>
                  <div className="summary-line total">
                    <span>Total</span>
                    <span>{formatPrice(totals.totalCents)}</span>
                  </div>
                  <button
                    className="primary-button"
                    disabled={pending || !canCheckout}
                    onClick={onPlaceOrder}
                  >
                    {pending
                      ? "Placing order…"
                      : retrying
                        ? "Retry checkout"
                        : "Place order"}
                    <ArrowRight size={20} />
                  </button>
                  <p className="demo-note">
                    Demo checkout · no payment required.
                  </p>
                </div>
              </>
            )}
            {error && (
              <div className="checkout-error" role="alert">
                {error}
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
