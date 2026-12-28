import { test, expect } from "@playwright/test";

test("browse, filter, manage the bag, persist it after reload, then checkout", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Meet the oddments." }),
  ).toBeVisible();
  await expect(page.locator(".product-card")).toHaveCount(6);
  await page.getByRole("button", { name: "Carry", exact: true }).click();
  await expect(page.locator(".product-card")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "Soft pocket" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "All objects" }).click();
  await page
    .getByRole("combobox", { name: "Sort products" })
    .selectOption("price-low");
  await expect(
    page.locator(".product-card").first().getByRole("heading"),
  ).toHaveText("Daisy dish");
  await page.getByRole("button", { name: "Add Loop mug to bag" }).click();
  await page.getByRole("button", { name: "Add Daisy dish to bag" }).click();
  await page.getByRole("button", { name: /^Bag/ }).click();
  const bag = page.getByRole("dialog");
  await expect(bag).toBeVisible();
  await bag.getByRole("button", { name: "Increase Loop mug quantity" }).click();
  await expect(bag.locator(".summary-line.total")).toHaveText("Total$72.00");
  await bag.getByRole("button", { name: "Remove Daisy dish" }).click();
  await expect(bag.locator(".summary-line.total")).toHaveText("Total$60.50");
  await page.reload();
  await page.getByRole("button", { name: /^Bag/ }).click();
  await expect(bag.locator(".summary-line.total")).toHaveText("Total$60.50");
  await bag.getByRole("button", { name: "Place order" }).click();
  await expect(bag.getByRole("heading", { name: "It's yours!" })).toBeVisible();
  await expect(bag.locator(".receipt-line.total")).toHaveText("Total$60.50");
  await bag.getByRole("button", { name: "Back to the collection" }).click();
  await expect(bag).not.toBeVisible();
  await expect(page.locator(".bag-count")).toHaveText("0");
  await page.reload();
  await page.getByRole("button", { name: "Last order" }).click();
  await expect(bag.getByRole("heading", { name: "It's yours!" })).toBeVisible();
});

test("mobile layout is navigable and interactive without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".product-card")).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByRole("button", { name: "Add Soft pocket to bag" }).click();
  await page.getByRole("button", { name: /^Bag/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Place order" })).toBeVisible();
  await page.getByRole("button", { name: "Close bag" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("a lost checkout response can be recovered even after the last unit sells out", async ({
  page,
}) => {
  await page.goto("/");
  const add = page.getByRole("button", { name: "Add Daisy dish to bag" });
  for (let i = 0; i < 3; i++) await add.click();
  await page.getByRole("button", { name: /^Bag/ }).click();

  let placedId = "";
  await page.route(
    "**/api/orders",
    async (route) => {
      // Complete the real checkout, but simulate the browser losing its response.
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      placedId = (await response.json()).id;
      await route.abort();
    },
    { times: 1 },
  );

  await page.getByRole("button", { name: "Place order" }).click();
  await expect(
    page.getByRole("button", { name: "Retry checkout" }),
  ).toBeEnabled();
  expect(placedId).toBeTruthy();

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Add Daisy dish to bag" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: /^Bag/ }).click();
  await page.getByRole("button", { name: "Retry checkout" }).click();

  const receipt = page.getByRole("dialog");
  await expect(
    receipt.getByRole("heading", { name: "It's yours!" }),
  ).toBeVisible();
  await expect(receipt.locator(".order-id")).toHaveText(placedId);
  const products = await (await page.request.get("/api/products")).json();
  expect(
    products.find((product: { id: string }) => product.id === "daisy-dish")
      .stock,
  ).toBe(0);
});
