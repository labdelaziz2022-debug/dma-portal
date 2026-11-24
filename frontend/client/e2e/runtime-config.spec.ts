import { expect, test } from "@playwright/test";

test("loads the runtime API base before initializing authentication", async ({ page }) => {
  await page.route("**/app.config.json", (route) => route.fulfill({
    json: { apiBaseUrl: "/gateway/" },
  }));
  await page.route("**/api/auth/config", (route) => route.fulfill({ json: { mode: "demo" } }));

  const authConfig = page.waitForRequest("**/api/auth/config");
  await page.goto("/orders");

  expect(new URL((await authConfig).url()).pathname).toBe("/gateway/api/auth/config");
});

test("uses the default API base when runtime config is absent", async ({ page }) => {
  await page.route("**/app.config.json", (route) => route.fulfill({ status: 404 }));
  await page.route("**/api/auth/config", (route) => route.fulfill({ json: { mode: "demo" } }));

  const authConfig = page.waitForRequest("**/api/auth/config");
  await page.goto("/orders");

  expect(new URL((await authConfig).url()).pathname).toBe("/api/auth/config");
});
