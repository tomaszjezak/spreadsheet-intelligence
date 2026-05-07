import { expect, test } from "@playwright/test";

test("assistant analyzes quotes and generates chart", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByText("Spreadsheet Intelligence")).toBeVisible();
  await expect(page.getByLabel("Spreadsheet canvas")).toBeVisible();
  await expect(page.getByLabel("AI assistant")).toBeVisible();

  await page.getByRole("button", { name: "Quote gaps" }).click();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/I flagged \d+ missing quote cells/)).toBeVisible();
  await expect(page.locator(".cell-warning").first()).toBeVisible();

  await page.getByLabel("Ask AI").fill("Make a chart of vendor totals and quote coverage");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Generated chart")).toBeVisible();
  await expect(page.getByText("Vendor Quote Coverage and Totals")).toBeVisible();
});

test("assistant adds decision columns from abstract requests", async ({ page }) => {
  await page.goto("/");

  await page
    .getByLabel("Ask AI")
    .fill("add columns or something to make it clear which vendors are actually cheapest ... some have missing items");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.locator('input[value="Line Cheapest Vendor"]')).toBeVisible();
  await expect(page.locator('input[value="Quote Coverage"]')).toBeVisible();
  await expect(page.locator('input[value="Bid Completeness"]')).toBeVisible();
  await expect(page.getByText(/I added 4 decision columns/)).toBeVisible();

  await page.getByLabel("Ask AI").fill("add a new column for made in ameria : just yes / no values");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.locator('input[value="Made In Ameria"]')).toBeVisible();
  await expect(page.getByText(/I added a "Made In Ameria" column/)).toBeVisible();
  await expect(page.locator(".cell-ai").first()).toBeVisible();
});

test("assistant adds true-total analysis rows", async ({ page }) => {
  await page.goto("/");

  await page
    .getByLabel("Ask AI")
    .fill(
      "add a new row that somehow analyzes what the true total is... these partial quotes make it seem like its lower price but theyre just missing quotes",
    );
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.locator('input[value="AI Raw Submitted Total"]')).toBeVisible();
  await expect(page.locator('input[value="AI Missing Quote Count"]')).toBeVisible();
  await expect(page.locator('input[value="AI Estimated True Total"]')).toBeVisible();
  await expect(page.locator('input[value="AI Recommendation"]')).toBeVisible();
  await expect(page.getByText(/I added 5 AI analysis rows/)).toBeVisible();
});
