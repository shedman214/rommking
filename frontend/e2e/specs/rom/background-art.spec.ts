import { STORAGE_STATE } from "../../support/auth";
import { gotoFirstRom } from "../../support/navigation";
import { expect, test } from "../../support/test";

test.describe("Game details backdrop", { tag: "@page:rom" }, () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  for (const colorScheme of ["light", "dark"] as const) {
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      test(`${colorScheme} at ${width}px keeps scrim behind content`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({
          colorScheme,
          reducedMotion: "no-preference",
        });
        await gotoFirstRom(page);

        await expect(page.locator("html")).toHaveClass(
          new RegExp(`r-${colorScheme}`),
        );
        await expect(page.locator(".r-det")).toBeVisible();

        const backdrop = page.locator(".r-bg");
        const scrim = backdrop.locator(":scope > .r-bg__overlay");
        const foreground = page.locator(".r-app-shell__body");
        await expect(backdrop).toHaveCSS("position", "fixed");
        await expect(backdrop).toHaveCSS("z-index", "0");
        await expect(backdrop).toHaveAttribute("aria-hidden", "true");
        await expect(scrim).toBeVisible();
        await expect(scrim).toHaveCSS("position", "absolute");
        await expect(scrim).toHaveCSS("pointer-events", "none");
        await expect(foreground).toHaveCSS("z-index", "2");
        await expect(page.locator(".r-bg__overlay")).toHaveCount(1);

        const bounds = await backdrop.boundingBox();
        expect(await scrim.boundingBox()).toEqual(bounds);
      });
    }
  }
});
