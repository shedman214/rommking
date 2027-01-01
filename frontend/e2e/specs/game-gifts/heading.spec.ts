import { seedUiState, STORAGE_STATE } from "../../support/auth";
import { gotoHydrated } from "../../support/navigation";
import { expect, test } from "../../support/test";

test.describe("Game Gifts page heading", { tag: "@page:game-gifts" }, () => {
  test.use({ storageState: STORAGE_STATE.admin });

  for (const width of [320, 1280]) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`uses the standard heading at ${width}px in ${colorScheme} mode`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await seedUiState(page);
        await gotoHydrated(page, "/game-gifts");

        const gifts = page.locator(".r-gifts");
        const heading = gifts.getByRole("heading", {
          name: "Game Gifts",
          level: 1,
        });
        await expect(heading).toBeVisible();
        const typography = await heading.evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            size: style.fontSize,
            weight: style.fontWeight,
            expectedSize: style.getPropertyValue("--r-font-size-3xl").trim(),
            expectedWeight: style
              .getPropertyValue("--r-font-weight-extrabold")
              .trim(),
          };
        });
        expect(typography.size).toBe(typography.expectedSize);
        expect(typography.weight).toBe(typography.expectedWeight);

        const refresh = gifts.getByRole("button", { name: "Refresh" });
        await expect(refresh).toBeVisible();
        await refresh.click({ trial: true });
      });
    }
  }
});
