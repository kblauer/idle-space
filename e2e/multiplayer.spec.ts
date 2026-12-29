import { randomBytes } from "node:crypto";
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
  await page.getByRole("button", { name: "Continue as test pilot" }).click();
  const name = `Test ${randomBytes(4).toString("hex")}`;
  await page.getByRole("textbox", { name: "Username" }).fill(name);
  await page.getByRole("button", { name: "Board your ship" }).click();
  await expect(page.getByTestId("own-name")).toHaveText(name);
  return { context, page, errors, name };
}

async function openMap(page: Page) {
  await page.getByRole("button", { name: "Map", exact: true }).click();
  return page.getByRole("dialog", { name: "Map" });
}

/** Points at many places in the scene and clicks the closest asteroid. Returns the name of its mineral. */
async function chooseAsteroid(page: Page): Promise<string> {
  const { width, height } = page.viewportSize()!;
  const hint = page.getByRole("tooltip");
  let chosen = "";
  // The camera still turns for a few seconds after the arrival, so the first click can miss.
  await expect(async () => {
    const found: { x: number; y: number; mineral: string; kilometres: number }[] = [];
    for (let y = height * 0.1; y < height * 0.7; y += height / 24) {
      for (let x = width * 0.25; x < width; x += width / 24) {
        await page.mouse.move(x, y);
        if (!(await hint.isVisible())) continue;
        const [, mineral, kilometres] = /^([A-Z][a-z]+)\s*([\d.]+) km/.exec(await hint.innerText()) ?? [];
        if (mineral) found.push({ x, y, mineral, kilometres: Number(kilometres) });
      }
    }
    found.sort((a, b) => a.kilometres - b.kilometres);
    expect(found).not.toEqual([]);
    const { x, y, mineral } = found[0]!;
    await page.mouse.click(x, y);
    await expect(page.getByRole("region", { name: "Target" })).toContainText(`${mineral} asteroid`, { timeout: 2_000 });
    chosen = mineral;
  }).toPass({ timeout: 60_000 });
  return chosen;
}

test("two pilots see each other travel, and a trip survives a reload", async ({ browser }, testInfo) => {
  test.slow();
  const a = await launchPilot(browser);
  const b = await launchPilot(browser);
  await b.page.getByRole("button", { name: "Pilots" }).click();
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

test("a pilot rebinds a key and changes the volume, and both are kept after a reload", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const settings = page.getByRole("dialog", { name: "Settings" });
  const map = page.getByRole("dialog", { name: "Map" });
  const mapKey = settings.getByRole("button", { name: /^Main key for Open or close map/ });
  const throttleKey = settings.getByRole("button", { name: /^Main key for Throttle up/ });
  const music = settings.getByRole("slider", { name: "Music volume" });

  await page.getByRole("button", { name: "Settings" }).click();
  await music.fill("0.2");
  await mapKey.click();
  await page.keyboard.press("Escape");
  await expect(mapKey).toHaveText("M");
  // W belongs to the throttle, which must lose it.
  await mapKey.click();
  await page.keyboard.press("w");
  await expect(mapKey).toHaveText("W");
  await expect(throttleKey).toHaveText("–");
  // In factories the same key can do something else, also together with Ctrl.
  const beltKey = settings.getByRole("button", { name: /^Main key for Belt/ });
  await beltKey.click();
  await page.keyboard.press("w");
  await expect(beltKey).toHaveText("W");
  await expect(mapKey).toHaveText("W");
  await beltKey.click();
  await page.keyboard.press("Control+Shift+k");
  await expect(beltKey).toHaveText("Ctrl+Shift+K");
  await expect(map).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("own-name")).toBeVisible();
  await page.keyboard.press("m");
  await expect(map).toBeHidden();
  await page.keyboard.press("w");
  await expect(map).toBeVisible();
  await page.keyboard.press("w");
  await expect(map).toBeHidden();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(music).toHaveValue("0.2");
  await settings.getByRole("button", { name: "Restore defaults" }).click();
  await expect(mapKey).toHaveText("M");
  await expect(throttleKey).toHaveText("W");
  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot mines an asteroid, finds the ore aboard after a reload, and sells it", async ({ browser }, testInfo) => {
  // Two trips across the system.
  test.setTimeout(240_000);
  const { context, page, errors } = await launchPilot(browser);
  const trip = page.getByTestId("own-trip");
  const cargo = page.getByRole("dialog", { name: "Cargo" });
  await expect(page.getByRole("button", { name: "Sell" })).toBeEnabled();

  let map = await openMap(page);
  await map.getByRole("button", { name: "The Drift" }).click();
  await map.getByRole("button", { name: "Engage FTL drive" }).click();
  await expect(trip).toHaveText("Near The Drift", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Sell" })).toBeDisabled();

  const mineral = await chooseAsteroid(page);
  await page.getByRole("button", { name: "Approach and mine" }).click();
  await expect(trip).toHaveText(`Approaching ${mineral} asteroid`);
  await expect(trip).toHaveText(`Mining ${mineral}`, { timeout: 90_000 });
  await testInfo.attach("mining", { body: await page.screenshot(), contentType: "image/png" });

  await page.reload();
  await expect(trip).toHaveText(`Mining ${mineral}`);
  await page.getByRole("button", { name: "Cargo" }).click();
  await expect(cargo.getByRole("row", { name: new RegExp(`^${mineral} [1-9]`) })).toBeVisible();
  await page.getByRole("button", { name: "Close cargo" }).click();
  await page.getByRole("button", { name: "Stop mining" }).click();
  await expect(trip).toHaveText("Holding position in Meridian");

  map = await openMap(page);
  await map.getByRole("button", { name: "Haven Station" }).click();
  await map.getByRole("button", { name: "Engage FTL drive" }).click();
  await expect(trip).toHaveText("Docked at Haven Station", { timeout: 90_000 });
  await expect(page.getByTestId("credits")).toHaveText("0 cr");

  const station = page.getByRole("dialog", { name: "Station" });
  await page.getByRole("button", { name: "Station", exact: true }).click();
  await expect(station.getByRole("button", { name: /^Buy factory/ })).toBeDisabled();
  await station.getByRole("button", { name: "Store all cargo" }).click();
  const stored = station.getByRole("row", { name: new RegExp(`^${mineral} [1-9]`) });
  await expect(stored).toBeVisible();
  await stored.getByRole("button", { name: "Load" }).click();
  await expect(station.getByRole("row", { name: new RegExp(`^${mineral} 0 [1-9]`) })).toBeVisible();
  await page.getByRole("button", { name: "Close station" }).click();

  await page.getByRole("button", { name: "Sell" }).click();
  await page.getByRole("button", { name: /^Sell for [1-9]/ }).click();
  await expect(page.getByTestId("credits")).toHaveText(/^[1-9]/);
  await expect(page.getByText("The hold is empty.")).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot looks at the ship's modules, and keys do not steer meanwhile", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const ship = page.getByRole("dialog", { name: "Ship" });
  await page.getByRole("button", { name: "Ship", exact: true }).click();
  await expect(ship.getByTestId("ship-grid")).toBeVisible();
  await expect(ship.getByRole("region", { name: "Performance" })).toContainText("400 m/s");
  await expect(ship.getByRole("region", { name: "Stored modules" })).toContainText("There are no modules here");
  await page.keyboard.press("m");
  await expect(page.getByRole("dialog", { name: "Map" })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(ship).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot changes their username, but not to a taken one", async ({ browser }) => {
  test.slow();
  const a = await launchPilot(browser);
  const b = await launchPilot(browser);
  await b.page.getByRole("button", { name: "Account" }).click();
  const account = b.page.getByRole("dialog", { name: "Account" });
  const username = account.getByRole("textbox", { name: "Username" });
  const change = account.getByRole("button", { name: "Change username" });

  await username.fill(a.name.toUpperCase());
  await change.click();
  await expect(account.getByRole("status")).toHaveText("Another pilot already has this name.");
  // Contains keys that would steer the ship or open the map.
  const name = `Wasd M ${randomBytes(3).toString("hex")}`;
  await username.fill("");
  await username.pressSequentially(name);
  await change.click();
  await expect(b.page.getByTestId("own-name")).toHaveText(name);

  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(b.page.getByRole("button", { name: "Continue as test pilot" })).toBeVisible();
  // Signing out must not be logged as an error either.
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.context.close();
  await b.context.close();
});
