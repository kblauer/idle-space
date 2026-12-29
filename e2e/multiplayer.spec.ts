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
  const map = page.getByRole("dialog", { name: "Map" });
  // It stays open until the pilot closes it.
  if (!(await map.isVisible())) await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(map).toBeVisible();
  return map;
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
  await a.page.getByRole("button", { name: "Engage FTL drive" }).click();
  await expect(map).toBeVisible();
  await expect(trip).toHaveText("En route to Cinder");
  await expect(seenByB).toContainText("En route to Cinder");
  await expect(a.page.locator("canvas")).toBeVisible();

  await a.page.reload();
  await expect(a.page.getByTestId("own-name")).toHaveText(a.name);
  await expect(trip).toHaveText("En route to Cinder");
  await expect(map).toBeVisible();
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
  await expect(map.getByRole("button", { name: "Pilgrim" })).toBeHidden();
  await map.getByRole("button", { name: "Whole galaxy" }).click();
  await expect(map.getByRole("button", { name: "Pilgrim" })).toBeVisible();
  await map.getByRole("button", { name: "My position" }).click();
  await map.getByRole("button", { name: "Kestrel" }).click();
  await page.getByRole("button", { name: "Engage warp drive" }).click();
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
  await page.getByRole("button", { name: "Engage FTL drive" }).click();
  await expect(trip).toHaveText("Near The Drift", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Sell" })).toBeDisabled();

  await page.getByRole("button", { name: "Close map" }).click();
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
  await page.getByRole("button", { name: "Engage FTL drive" }).click();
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

test("a pilot looks at the ship's modules", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const ship = page.getByRole("dialog", { name: "Ship" });
  await page.getByRole("button", { name: "Ship", exact: true }).click();
  await expect(ship.getByTestId("ship-grid")).toBeVisible();
  await expect(ship.getByRole("region", { name: "Performance" })).toContainText("400 m/s");
  await expect(ship.getByRole("region", { name: "Stored modules" })).toContainText("There are no modules here");
  await page.keyboard.press("Escape");
  await expect(ship).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot trades the ship in for larger ones", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const debug = page.getByRole("dialog", { name: "Debug" });
  await page.getByRole("button", { name: "Debug" }).click();
  await debug.getByRole("spinbutton", { name: "Credits" }).fill("400000");
  await debug.getByRole("button", { name: "Give credits" }).click();
  await debug.getByRole("button", { name: "Close debug" }).click();
  await page.getByRole("button", { name: "Ship", exact: true }).click();
  const ship = page.getByRole("dialog", { name: "Ship" });
  const performance = ship.getByRole("region", { name: "Performance" });
  await ship.getByRole("button", { name: "Halberd: Buy for 50,000 cr" }).click();
  await expect(performance).toContainText("400 units");
  await expect(page.getByTestId("credits")).toHaveText("350,000 cr");
  await ship.getByRole("button", { name: "Colossus: Buy for 350,000 cr" }).click();
  await expect(performance).toContainText("1500 units");
  await expect(ship.getByTestId("ship-grid")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("credits")).toHaveText("0 cr");
  await expect(performance).toContainText("1500 units");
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

test("a pilot arranges several windows, and finds them again after a reload", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const cargo = page.getByRole("dialog", { name: "Cargo" });
  const pilots = page.getByRole("dialog", { name: "Pilots" });
  await page.getByRole("button", { name: "Cargo" }).click();
  await page.getByRole("button", { name: "Pilots", exact: true }).click();
  await expect(cargo).toBeVisible();
  await expect(pilots).toBeVisible();

  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };
  const before = (await pilots.boundingBox())!;
  await drag(before.x + 100, before.y + 20, 0, 150);
  const moved = (await pilots.boundingBox())!;
  expect(moved.y).toBeCloseTo(before.y + 150, 0);
  await drag(moved.x + moved.width - 8, moved.y + moved.height - 8, -60, 90);
  const resized = (await pilots.boundingBox())!;
  expect(resized.width).toBeCloseTo(moved.width - 60, 0);
  expect(resized.height).toBeCloseTo(moved.height + 90, 0);
  // No window can be lost outside of the page.
  await drag(resized.x + 100, resized.y + 20, -3_000, -3_000);
  const cornered = (await pilots.boundingBox())!;
  expect(Math.min(cornered.x, cornered.y)).toBeGreaterThanOrEqual(0);

  await page.reload();
  await expect(cargo).toBeVisible();
  await expect.poll(() => pilots.boundingBox()).toEqual(cornered);
  await page.getByRole("button", { name: "Close pilots" }).click();
  await page.reload();
  await expect(cargo).toBeVisible();
  await expect(pilots).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot fires an auto-miner at an asteroid from the list, and recalls it", async ({ browser }, testInfo) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const trip = page.getByTestId("own-trip");
  const debug = page.getByRole("dialog", { name: "Debug" });
  const cargo = page.getByRole("dialog", { name: "Cargo" });
  const station = page.getByRole("dialog", { name: "Station" });
  await page.getByRole("button", { name: "Debug" }).click();
  await debug.getByRole("combobox", { name: "Item" }).selectOption("autoMiner1");
  await debug.getByRole("spinbutton", { name: "Units" }).fill("1");
  await debug.getByRole("button", { name: "Give items" }).click();
  await debug.getByRole("combobox", { name: "Place" }).selectOption("drift");
  await debug.getByRole("button", { name: "Go to place" }).click();
  await expect(trip).toHaveText("Near The Drift");
  await debug.getByRole("button", { name: "Close debug" }).click();

  await page.getByRole("button", { name: "Cargo" }).click();
  await cargo.getByRole("button", { name: "Auto-miner Mk I" }).click();
  await cargo.getByRole("button", { name: "Fire at an asteroid" }).click();
  await cargo.getByRole("combobox", { name: "Deliver to" }).selectOption({ label: "Haven Station" });
  await testInfo.attach("aiming", { body: await page.screenshot(), contentType: "image/png" });
  await cargo.getByRole("list", { name: /^Asteroids/ }).getByRole("button").first().click();
  await expect(trip).toHaveText(/^Approaching .+ asteroid to fire a miner$/);
  await expect(cargo).toContainText("The hold is empty.");
  await page.getByRole("button", { name: "Close cargo" }).click();
  await expect(trip).toHaveText("Holding position in Meridian", { timeout: 90_000 });
  // The miner needs a few seconds to get there.
  await page.waitForTimeout(6_000);
  await testInfo.attach("miner", { body: await page.screenshot(), contentType: "image/png" });

  await page.getByRole("button", { name: "Debug" }).click();
  await debug.getByRole("combobox", { name: "Place" }).selectOption("haven");
  await debug.getByRole("button", { name: "Go to place" }).click();
  await expect(trip).toHaveText("Docked at Haven Station");
  await debug.getByRole("button", { name: "Close debug" }).click();
  await page.getByRole("button", { name: "Station", exact: true }).click();
  const miners = station.getByRole("region", { name: "Auto-miners" });
  await expect(miners).toContainText("2/min");
  await miners.getByRole("button", { name: "Recall" }).click();
  await expect(miners).toBeHidden();
  await expect(station.getByRole("row", { name: /^Auto-miner Mk I 1 / })).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

// Guests may debug, because there are none on the live site.
test("a tester gets credits and modules, and teleports", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const trip = page.getByTestId("own-trip");
  const debug = page.getByRole("dialog", { name: "Debug" });
  await page.getByRole("button", { name: "Debug" }).click();
  await debug.getByRole("spinbutton", { name: "Credits" }).fill("2500");
  await debug.getByRole("button", { name: "Give credits" }).click();
  await expect(page.getByTestId("credits")).toHaveText("2,500 cr");
  await debug.getByRole("button", { name: "Take credits" }).click();
  await expect(page.getByTestId("credits")).toHaveText("0 cr");

  await debug.getByRole("combobox", { name: "Place" }).selectOption("perch");
  await debug.getByRole("button", { name: "Go to place" }).click();
  await expect(trip).toHaveText("Docked at Perch Station");
  await debug.getByRole("combobox", { name: "Item" }).selectOption("railgun");
  await debug.getByRole("combobox", { name: "Where" }).selectOption("perch");
  await debug.getByRole("button", { name: "Give items" }).click();
  await debug.getByRole("button", { name: "Close debug" }).click();
  await page.getByRole("button", { name: "Ship", exact: true }).click();
  await expect(page.getByRole("region", { name: "Stored modules" })).toContainText("Railgun × 10");
  await page.getByRole("button", { name: "Close ship" }).click();

  await page.getByRole("button", { name: "Debug" }).click();
  await debug.getByRole("combobox", { name: "System" }).selectOption("thule");
  await debug.getByRole("button", { name: "AU" }).click();
  await debug.getByRole("spinbutton", { name: "X" }).fill("-1.5");
  await debug.getByRole("button", { name: "Go to point" }).click();
  await expect(trip).toHaveText("Holding position in Thule");
  await expect(debug.getByRole("region", { name: "Position" })).toContainText("-224,400,000,000 m");
  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot destroys the enemies of a contract and is paid for it", async ({ browser }, testInfo) => {
  // Two trips and a fight.
  test.setTimeout(300_000);
  const { context, page, errors } = await launchPilot(browser);
  const trip = page.getByTestId("own-trip");
  const contracts = page.getByRole("dialog", { name: "Contracts" });
  const contract = contracts.getByRole("listitem").filter({ hasText: "Minimal threat" });

  await page.getByRole("button", { name: "Contracts", exact: true }).click();
  await contract.first().getByRole("button", { name: "Accept" }).click();
  await contract.getByRole("button", { name: "Set waypoint" }).click();
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(trip).toHaveText("On the way to a fight");
  await contracts.getByRole("button", { name: "Close contracts" }).click();

  await expect(trip).toHaveText("Fighting the Riven", { timeout: 90_000 });
  const abilities = page.getByRole("group", { name: "Abilities" });
  await abilities.getByRole("button", { name: "Overcharge" }).click();
  await expect(abilities.getByRole("button", { name: /^Overcharge, ready in/ })).toBeDisabled();
  await testInfo.attach("battle", { body: await page.screenshot(), contentType: "image/png" });
  await expect(page.getByText("All enemies destroyed")).toBeVisible({ timeout: 90_000 });

  await page.getByRole("button", { name: "Return to Haven Station" }).click();
  await expect(trip).toHaveText("Docked at Haven Station", { timeout: 90_000 });
  await page.getByRole("button", { name: "Contracts", exact: true }).click();
  await contracts.getByRole("button", { name: /^Report for/ }).click();
  await expect(contracts.getByText("0 / 5")).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});

test("a pilot takes freight on board and abandons it", async ({ browser }) => {
  test.slow();
  const { context, page, errors } = await launchPilot(browser);
  const contracts = page.getByRole("dialog", { name: "Contracts" });
  await page.getByRole("button", { name: "Contracts", exact: true }).click();
  const offer = contracts.getByRole("listitem").filter({ hasText: "Freight" });
  await offer.first().getByRole("button", { name: "Accept" }).click();
  await expect(contracts.getByText("1 / 5")).toBeVisible();

  await page.getByRole("button", { name: "Cargo", exact: true }).click();
  await expect(page.getByText(/units are freight for contracts/)).toBeVisible();
  await page.getByRole("button", { name: "Close cargo" }).click();
  await contracts.getByRole("button", { name: "Abandon" }).click();
  await expect(contracts.getByText("0 / 5")).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});
