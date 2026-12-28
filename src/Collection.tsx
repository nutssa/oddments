import { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, Plus } from "lucide-react";
import { formatPrice, type CartItem, type Product } from "../shared/shop.ts";

const categories = ["All objects", "Home", "Carry", "Paper"] as const;
type Category = (typeof categories)[number];
type Sort = "curated" | "price-low" | "price-high";

function ProductCard({
  product,
  quantity,
  onAdd,
}: {
  product: Product;
  quantity: number;
  onAdd: () => void;
}) {
  const unavailable = product.stock === 0;
  const atLimit = quantity >= product.stock;
  return (
    <article className="product-card">
      <div className="product-image" style={{ background: product.color }}>
        <img
          src={product.image}
          alt={product.name}
          loading="lazy"
          width="512"
          height="512"
        />
        {unavailable ? (
          <span className="stock-label">Out of stock</span>
        ) : product.stock <= 3 ? (
          <span className="stock-label">Only {product.stock} left</span>
        ) : null}
        <button
          className="add-button"
          type="button"
          aria-label={`Add ${product.name} to bag`}
          disabled={atLimit}
          onClick={onAdd}
          title={
            unavailable
              ? "Out of stock"
              : atLimit
                ? "All available items in your bag"
                : "Add to bag"
          }
        >
          {quantity > 0 && !atLimit ? (
            <>
              <Plus size={17} />
              <span>{quantity} in bag</span>
            </>
          ) : atLimit && !unavailable ? (
            <Check size={20} />
          ) : (
            <Plus size={21} />
          )}
        </button>
      </div>
      <div className="product-heading">
        <h3>{product.name}</h3>
        <span>{formatPrice(product.priceCents)}</span>
      </div>
      <p className="product-description">{product.description}</p>
    </article>
  );
}

type CollectionProps = {
  products: Product[];
  cart: CartItem[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onAdd: (product: Product) => void;
};

export function Collection({
  products,
  cart,
  loading,
  error,
  onRetry,
  onAdd,
}: CollectionProps) {
  const [category, setCategory] = useState<Category>("All objects");
  const [sort, setSort] = useState<Sort>("curated");

  const display = useMemo(() => {
    const result = products.filter(
      (product) => category === "All objects" || product.category === category,
    );
    if (sort !== "curated") {
      result.sort((a, b) =>
        sort === "price-low"
          ? a.priceCents - b.priceCents
          : b.priceCents - a.priceCents,
      );
    }
    return result;
  }, [products, category, sort]);

  return (
    <section
      className="collection"
      id="collection"
      aria-labelledby="collection-title"
    >
      <div className="collection-head">
        <div>
          <h2 id="collection-title">Meet the oddments.</h2>
          <p>
            {loading
              ? "Loading the collection…"
              : `${display.length} little things to make yours.`}
          </p>
        </div>
        <label className="sort-label">
          <span className="sr-only">Sort products</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
          >
            <option value="curated">Curated order</option>
            <option value="price-low">Price: low to high</option>
            <option value="price-high">Price: high to low</option>
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>
      </div>
      <div className="filters" aria-label="Filter products">
        {categories.map((item) => (
          <button
            key={item}
            onClick={() => setCategory(item)}
            aria-pressed={category === item}
            className={category === item ? "filter active" : "filter"}
          >
            {item}
          </button>
        ))}
      </div>
      {error ? (
        <div className="catalog-error" role="alert">
          <p>{error}</p>
          <button className="text-button" onClick={onRetry}>
            Try again <ArrowRight size={16} />
          </button>
        </div>
      ) : loading ? (
        <div className="product-grid" aria-label="Loading products">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton" />
          ))}
        </div>
      ) : (
        <div className="product-grid">
          {display.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              quantity={
                cart.find((i) => i.productId === product.id)?.quantity || 0
              }
              onAdd={() => onAdd(product)}
            />
          ))}
          {display.length === 0 && (
            <p className="catalog-error">No objects in this collection yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
