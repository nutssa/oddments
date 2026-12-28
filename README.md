# Oddments

A little shop for everyday objects with personality. Built as a full-stack checkout project for the Lineate Junior Software Engineer assignment.

![Oddments storefront](docs/storefront.webp)

## Getting started

You'll need Node.js 24 and npm.

```bash
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). The frontend runs on port 5173 and the API runs on 3001. On the first run, the server creates the SQLite database, runs the migrations and adds six sample products. No database credentials are needed.

To run the production build instead:

```bash
npm run build
npm start
```

Open [localhost:3001](http://localhost:3001).

Docker configuration is included. To build and run it, use `docker compose up --build`. It uses a named volume to keep orders and inventory.

## What you can do

- Browse and filter the collection, sort products by price.
- Add, remove and change the quantities of products in a bag that survives a page refresh.
- View the subtotal, shipping and total before placing an order.
- Place an order and see its receipt, which is saved in the database.
- See available inventory and recover an interrupted checkout without creating a duplicate order.

Shipping is $4.50, or free on orders of $65 or more. This is a demo shop, so no payment or personal information is collected.

![The checkout drawer](docs/checkout.webp)

## How it works

The frontend uses React and TypeScript, and the API uses Express with Zod validation. Both share the same types and money calculation helpers.

SQLite is a good fit for a small project like this because it keeps setup simple while still supporting transactions and foreign key constraints. For a shop with sustained concurrent writes, PostgreSQL would be a better fit.

```text
src/          Storefront, collection, bag and API client
server/       API routes, database setup and order logic
shared/       Types and price calculations
migrations/   Database schema and sample catalog
tests/        Unit, API and browser tests
public/       Product images
.github/      CI workflow
```

### Checkout

The client sends product IDs, quantities and a checkout request ID. Prices are always read from the database rather than trusted from the browser. Money is stored as integer cents to avoid floating-point rounding errors.

Order creation uses one database transaction. It locks writes before checking stock, saves the order and its items, and decreases inventory. If any step fails, the transaction rolls back. The original product names and prices are saved with the order, so later catalog changes do not change old receipts.

Each checkout also has a unique request ID. If the server saves an order but the browser loses the response, retrying the same request returns the existing order instead of creating another one. Reusing the ID with a different bag is rejected.

### API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Check database availability |
| GET | `/api/products` | List products and current stock |
| POST | `/api/orders` | Create an order or return an existing one |
| GET | `/api/orders/:id` | Retrieve a saved order |

Example checkout request:

```json
{
  "requestId": "123e4567-e89b-42d3-a456-426614174000",
  "items": [
    { "productId": "loop-mug", "quantity": 2 },
    { "productId": "daisy-dish", "quantity": 1 }
  ]
}
```

A successful new order returns 201. A retry returns 200; invalid input returns 400, while insufficient stock or a request ID conflict returns 409.

## Testing

```bash
npm run check
```

Runs TypeScript checks, tests and the production build.

```bash
npx playwright install chromium
npm run test:e2e
```

The tests cover cart totals, invalid requests, server-side prices, order persistence, rollback, competing purchases for the last item, duplicate checkout requests, lost responses and the browser flow on desktop and mobile. The GitHub Actions workflow runs these checks on pushes and pull requests.

## Notes

The database is stored at `data/oddments.sqlite` by default. You can override it with `DB_PATH` and the API port with `PORT`. If you change the development port, update the Vite proxy too. To reset the demo, stop the server and remove the local `data/` directory; this removes saved orders as well.

The only order status is `placed`. Authentication, real payments, fulfilment and further status transitions would be the next steps for a real store.

AI tools were used to assist development and create the product imagery, as allowed by the assignment.
