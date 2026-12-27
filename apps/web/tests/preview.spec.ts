import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Priority incidents")).toBeVisible();
});
test("review, undo, keyboard search and focus restoration", async ({
  page,
}) => {
  const row = page.getByRole("button", {
    name: "Suspicious privilege escalation",
  });
  await row.click();
  await page.getByText("Mark reviewed").click();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  const field = page.getByPlaceholder("Find an incident or asset…");
  await expect(field).toBeFocused();
  await field.fill("INC-1048");
  await field.press("Enter");
  await page.getByText("Undo review").click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Reviewed", { exact: true })).toHaveCount(0);
});
test("unknown coverage, search, empty state and paging", async ({ page }) => {
  await page.getByText("Review 4 unverified assets").click();
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await page.getByPlaceholder("Search by hostname").fill("missing");
  await page.getByText("Clear filters").click();
  await page.getByLabel("Next page").click();
  await expect(page.getByText("11–20 of 128")).toBeVisible();
});
test("time range, activity keyboard and drilldown", async ({ page }) => {
  await page.getByLabel("Event time range").selectOption("1");
  const slider = page.getByRole("slider");
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /05-25 00:00 UTC/);
  await page.getByRole("button", { name: "Explore events" }).click();
  await expect(page.getByText("1–10 of 56")).toBeVisible();
});
test("mobile tour and recovery", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("button", { name: "Navigation" }).click();
  await page.getByText("Guided tour").filter({ visible: true }).first().click();
  await page.getByText("Next", { exact: true }).click();
  await page.getByText("Open Assets").click();
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await page.getByRole("button", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Data state").selectOption("Disconnected");
  await page.getByText("Done").click();
  await expect(page.getByText("Source disconnected")).toBeVisible();
  await page.getByText("Load sample data").click();
  await expect(page.getByRole("status")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(4);
});
test("responsive overview and local resources", async ({ page }, info) => {
  const external: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).hostname !== "127.0.0.1") external.push(req.url());
  });
  await page.reload();
  await expect(page.getByText("Priority incidents")).toBeVisible();
  for (const width of [1440, 1081, 861, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 940 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await page.screenshot({
      path: info.outputPath(width + ".png"),
      fullPage: true,
    });
  }
  expect(external).toEqual([]);
});
for (const dark of [false, true])
  test(
    "overview accessibility " + (dark ? "dark" : "light"),
    async ({ page }) => {
      if (dark) await page.getByLabel("Switch theme").click();
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        violations.map((v) => [
          v.id,
          v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
        ]),
      ).toEqual([]);
    },
  );
