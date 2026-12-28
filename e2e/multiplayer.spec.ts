import { type Browser, expect, type Page, test } from "@playwright/test";

/**
 * CI machines draw the scene on the CPU. At full speed that leaves no time for the interface or for other tests,
 * so the game draws only a few frames per second here.
 */
function drawSlowly() {
  window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 200);
  window.cancelAnimationFrame = (id) => window.clearTimeout(id);
}

async function launchPilot(browser: Browser) {
  const context = await browser.newContext();
  await context.addInitScript(drawSlowly);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Shaders that do not compile are only reported here.
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  const ownName = page.getByTestId("own-name");
  await expect(ownName).toHaveText(/^Pilot-/);
  return { context, page, errors, name: await ownName.innerText() };
}

async function openMap(page: Page) {
  await page.getByRole("button", { name: "Map", exact: true }).click();
  return page.getByRole("dialog", { name: "Map" });
}

test("two pilots see each other travel, and a trip survives a reload", async ({ browser }, testInfo) => {
  test.slow();
  const a = await launchPilot(browser);
  const b = await launchPilot(browser);
  const seenByB = b.page.getByRole("listitem").filter({ hasText: a.name });
  const trip = a.page.getByTestId("own-trip");

  await expect(seenByB).toContainText("Docked at Haven Station");
  const map = await openMap(a.page);
  await map.getByRole("button", { name: "Cinder" }).click();
  await map.getByRole("button", { name: "Engage FTL drive" }).click();
  await expect(map).toBeHidden();
  await expect(trip).toHaveText("En route to Cinder");
  await expect(seenByB).toContainText("En route to Cinder");
  await expect(a.page.locator("canvas")).toBeVisible();

  await a.page.reload();
  await expect(a.page.getByTestId("own-name")).toHaveText(a.name);
  await expect(trip).toHaveText("En route to Cinder");
  await expect(a.page.getByRole("progressbar", { name: "Spooling FTL drive" })).toBeVisible({ timeout: 30_000 });
  await expect(trip).toHaveText("In orbit of Cinder", { timeout: 40_000 });

  await testInfo.attach("scene", { body: await a.page.screenshot(), contentType: "image/png" });
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.context.close();
  await b.context.close();
});

test("a pilot undocks, steers by hand, and picks another system on the map", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const trip = page.getByTestId("own-trip");

  await page.getByRole("button", { name: "Undock" }).click();
  await expect(trip).toHaveText("Holding position in Meridian", { timeout: 40_000 });
  await page.getByRole("button", { name: "Take the helm" }).click();
  await page.getByRole("slider", { name: "Throttle" }).fill("0.5");
  await expect(trip).toHaveText("Under manual control");
  await page.getByRole("button", { name: "Release helm" }).click();
  await expect(trip).toHaveText("Holding position in Meridian");

  const map = await openMap(page);
  await map.getByRole("button", { name: "Galaxy" }).click();
  await map.getByRole("button", { name: "Kestrel" }).click();
  await map.getByRole("button", { name: "Engage warp drive" }).click();
  await expect(trip).toHaveText("En route to Kestrel Star");
  await expect(page.getByRole("progressbar", { name: "Spooling warp drive" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(trip).toHaveText("Holding position in Meridian");

  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot rebinds a key, and it is kept after a reload", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const settings = page.getByRole("dialog", { name: "Settings" });
  const map = page.getByRole("dialog", { name: "Map" });
  const mapKey = settings.getByRole("button", { name: /^Main key for Open or close map/ });
  const throttleKey = settings.getByRole("button", { name: /^Main key for Throttle up/ });

  await page.getByRole("button", { name: "Settings" }).click();
  await mapKey.click();
  await page.keyboard.press("Escape");
  await expect(mapKey).toHaveText("M");
  // W belongs to the throttle, which must lose it.
  await mapKey.click();
  await page.keyboard.press("w");
  await expect(mapKey).toHaveText("W");
  await expect(throttleKey).toHaveText("–");
  await expect(map).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("own-name")).toHaveText(/^Pilot-/);
  await page.keyboard.press("m");
  await expect(map).toBeHidden();
  await page.keyboard.press("w");
  await expect(map).toBeVisible();
  await page.keyboard.press("w");
  await expect(map).toBeHidden();

  await page.getByRole("button", { name: "Settings" }).click();
  await settings.getByRole("button", { name: "Restore defaults" }).click();
  await expect(mapKey).toHaveText("M");
  await expect(throttleKey).toHaveText("W");
  expect(errors).toEqual([]);
  await context.close();
});
