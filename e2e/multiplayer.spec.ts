import { type Browser, expect, test } from "@playwright/test";

async function launchPilot(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const ownName = page.getByTestId("own-name");
  await expect(ownName).toHaveText(/^Pilot-/);
  return { context, page, errors, name: await ownName.innerText() };
}

test("two pilots see each other travel, and a trip survives a reload", async ({ browser }, testInfo) => {
  const a = await launchPilot(browser);
  const b = await launchPilot(browser);
  const seenByB = b.page.getByRole("listitem").filter({ hasText: a.name });

  await expect(seenByB).toContainText("Docked at Haven Station");
  await a.page.getByRole("button", { name: "Cinder" }).click();
  await expect(a.page.getByTestId("own-trip")).toHaveText("En route to Cinder");
  await expect(seenByB).toContainText("En route to Cinder");
  await expect(a.page.locator("canvas")).toBeVisible();

  await a.page.reload();
  await expect(a.page.getByTestId("own-name")).toHaveText(a.name);
  await expect(a.page.getByTestId("own-trip")).toHaveText("En route to Cinder");

  await testInfo.attach("scene", { body: await a.page.screenshot(), contentType: "image/png" });
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.context.close();
  await b.context.close();
});
