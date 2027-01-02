import type { Page } from "@playwright/test";
import { STORAGE_STATE } from "../../support/auth";
import { gotoHydrated } from "../../support/navigation";
import { expect, test } from "../../support/test";

const GAME = "a[data-focus-key^='rom-']";
const FIRST_GAME = `${GAME}, a[data-focus-key='home-cinema-featured']`;

async function connectPad(page: Page) {
  await page.evaluate(() => {
    const pad = {
      index: 0,
      id: "E2E controller",
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({
        pressed: false,
        touched: false,
        value: 0,
      })),
      timestamp: 0,
    };
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => [pad],
    });
    (document.activeElement as HTMLElement | null)?.blur();
    window.dispatchEvent(new Event("gamepadconnected"));
  });
}

async function pressPad(page: Page, index: number) {
  await page.evaluate(async (buttonIndex) => {
    const button = navigator.getGamepads()[0]!.buttons[buttonIndex]!;
    Object.assign(button, { pressed: true, touched: true, value: 1 });
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await frame();
    await frame();
    Object.assign(button, { pressed: false, touched: false, value: 0 });
    await frame();
    await frame();
  }, index);
}

test.describe("Home controller navigation", { tag: "@page:home" }, () => {
  test.use({ storageState: STORAGE_STATE.admin });

  for (const width of [390, 768, 1440]) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`focuses and opens a game at ${width}px in ${colorScheme}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme });
        await gotoHydrated(page, "/");
        await expect(page.locator(GAME).first()).toBeVisible();
        await page.bringToFront();
        await connectPad(page);

        const focusedGame = page
          .locator(FIRST_GAME)
          .and(page.locator(":focus"));
        await expect(focusedGame).toHaveCount(1);
        await expect(page.locator("html")).toHaveAttribute("data-input", "pad");

        const href = await focusedGame.getAttribute("href");
        expect(href).toMatch(/^\/rom\/\d+$/);
        // Standard gamepad button 0 is Xbox A / PlayStation Cross.
        await pressPad(page, 0);
        await expect(page).toHaveURL((url) => url.pathname === href);
      });

      test(`TV Mode controls fit and open details at ${width}px in ${colorScheme}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme });
        await gotoHydrated(page, "/");
        await expect(page.locator(GAME).first()).toBeVisible();
        await page.locator('[data-layout="tv"]').click();
        await expect(page.locator(".r-home--tv")).toBeVisible();
        const spotlight = page.locator('[data-test="home-tv-spotlight"]');
        await expect(spotlight).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow).toBe(false);

        await page.bringToFront();
        await connectPad(page);
        await expect(
          page.locator(FIRST_GAME).and(page.locator(":focus")),
        ).toHaveCount(1);
        // D-pad up from the first game row reaches the spotlight action row.
        await pressPad(page, 12);
        await expect(spotlight.locator(":focus")).toHaveCount(1);
        const details = spotlight.locator('[data-test="tv-details"]');
        if (!(await details.evaluate((el) => el === document.activeElement))) {
          // D-pad right selects Details when Play or Resume is available.
          await pressPad(page, 15);
        }
        await expect(details).toBeFocused();
        const href = await details.getAttribute("href");
        expect(href).toMatch(/^\/rom\/\d+$/);
        await pressPad(page, 0);
        await expect(page).toHaveURL((url) => url.pathname === href);
      });
    }
  }
});
