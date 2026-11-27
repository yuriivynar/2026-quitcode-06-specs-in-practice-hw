// Демо ДЗ 6 за рев'ю викладача (koldovsky/2026-quitcode-06-specs-in-practice-hw#7, порада 3): Playwright записує відео.
// Ціль: локальна збірка main @ 4d13688 (`npm run start`), база — проєкт staging (з .env.local); акаунт manager.a@example.test.
// Пароль береться з DEMO_USER_PASSWORD (node --env-file=.env.local) і не друкується; у відео поле пароля — крапки.
import { mkdirSync, readdirSync, renameSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire("D:/property-workflows/package.json");
const { chromium, expect } = require("@playwright/test");

const BASE = "http://localhost:3000";
const OUT = process.argv[2];
const CASE = "Apartment 12, move-in";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ slowMo: 250 });
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: OUT, size: { width: 1280, height: 800 } },
  locale: "en-GB",
  timezoneId: "Europe/Kyiv",
});
// Підпис кроку демо — накладка сценарію, не частина застосунку (переживає переходи між сторінками).
await context.addInitScript(() => {
  const draw = () => {
    if (!document.body) return requestAnimationFrame(draw);
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;max-width:90%;padding:8px 14px;border-radius:8px;font:500 15px/1.35 system-ui,sans-serif;background:rgba(15,23,42,.88);color:#fff;pointer-events:none"; // design-ok: накладка сценарію демо, не код застосунку
      document.body.appendChild(el);
    }
    el.textContent = "Demo WS6 · " + (sessionStorage.getItem("demo-caption") ?? "");
  };
  draw();
  window.addEventListener("demo-caption", draw);
});
const page = await context.newPage();
const caption = async (text, ms = 1800) => {
  await page.evaluate((t) => {
    sessionStorage.setItem("demo-caption", t);
    window.dispatchEvent(new Event("demo-caption"));
  }, text);
  await page.waitForTimeout(ms);
};
const task = (name) => page.getByTestId("run-task").filter({ hasText: name });

try {
  await page.goto(`${BASE}/login`);
  await caption("local build of main @ 4d13688, staging database · sign in as manager.a@example.test", 2500);
  await page.getByLabel("Email").pressSequentially("manager.a@example.test", { delay: 30 });
  await page.getByLabel("Password").fill(process.env.DEMO_USER_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await caption("signed in as manager A", 1500);

  await page.goto(`${BASE}/runs/new`);
  await caption("1. Launch the template «Tenant move-in»: 3 required and 2 optional tasks");
  await page.locator("select#template").selectOption({ label: "Tenant move-in" });
  await page.getByRole("button", { name: "Choose" }).click();
  await page.waitForURL(/template=/);
  await page.getByLabel("Case name").pressSequentially(CASE, { delay: 40 });
  const assignee = page.getByLabel("Assignee of Collect the deposit");
  await assignee.scrollIntoViewIfNeeded();
  await caption("assignees are shown by email (no names): " + (await assignee.locator("option").allTextContents()).slice(1, 4).join(", ") + " …", 3500);
  await assignee.selectOption({ label: "manager.b@example.test" });
  await caption("«Collect the deposit» → manager.b@example.test", 1800);
  await page.getByRole("button", { name: "Launch", exact: true }).click();
  await page.waitForURL(/\/runs\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("run-status")).toHaveText("in progress");
  await caption("run launched: «in progress», 0 of 5 done", 2500);

  for (const name of ["Sign the lease", "Collect the deposit"]) {
    await caption(`2. «${name}» is required but not the last one → «Mark as done» without confirmation`);
    await task(name).getByRole("button", { name: "Mark as done" }).click();
    await expect(task(name).getByTestId("task-status")).toHaveText("done");
    await page.waitForTimeout(1200);
  }

  const last = task("Hand over the keys");
  await caption("3. «Hand over the keys» is the last required task → confirmation in the same row");
  await last.getByRole("button", { name: "Mark as done" }).click();
  await expect(last.getByText("This cannot be undone")).toBeVisible();
  await page.waitForTimeout(2200);
  await caption("Cancel → the task stays «to do», the run stays «in progress»");
  await last.getByRole("button", { name: "Cancel" }).click();
  await expect(last.getByTestId("task-status")).toHaveText("to do");
  await expect(page.getByTestId("run-status")).toHaveText("in progress");
  await page.waitForTimeout(2000);

  await caption("4. «Mark as done» again → Confirm → the run becomes «completed»");
  await last.getByRole("button", { name: "Mark as done" }).click();
  await last.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("run-status")).toHaveText("completed");
  await caption("«completed»: 3 of 5 done — optional tasks do not block completion", 3500);

  await page.goto(`${BASE}/runs`);
  await caption("Runs list: the newest run is on top, status «completed»", 3500);
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) {
    const target = path.join(OUT, "ws6-demo.webm");
    renameSync(await video.path(), target);
    console.log("video:", target, readdirSync(OUT));
  }
}
