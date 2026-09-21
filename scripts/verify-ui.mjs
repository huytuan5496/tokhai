import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { port } = JSON.parse(await fs.readFile("data/runtime.json", "utf8"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await fs.mkdir("output/qa", { recursive: true });
try {
  await page.goto(`http://127.0.0.1:${port}`);
  await page.getByRole("button", { name: "Nạp bộ mẫu GRW" }).click();
  await page.getByRole("heading", { name: "GIN01426E192" }).waitFor();
  assert.equal(
    await page.getByLabel("Số hóa đơn", { exact: true }).inputValue(),
    "GIN01426E192",
  );
  await page.screenshot({
    path: "output/qa/desktop-general.png",
    fullPage: false,
  });
  await page.getByRole("button", { name: "Hàng hóa", exact: false }).click();
  assert.equal(
    await page.getByLabel("Số lượng dòng 1", { exact: true }).inputValue(),
    "1761",
  );
  await page
    .getByLabel("Mô tả hàng dòng 1", { exact: true })
    .fill("Thiết bị biến tần điện mặt trời");
  await page.getByLabel("Đã soát mô tả, xuất xứ và HS").check();
  await page.getByLabel("Mã HS dòng 1", { exact: true }).fill("85044090");
  assert.equal(
    await page.getByLabel("Đã soát mô tả, xuất xứ và HS").isChecked(),
    false,
  );
  await page.screenshot({
    path: "output/qa/desktop-items.png",
    fullPage: false,
  });
  await page
    .getByRole("button", { name: "Đối chiếu mẫu", exact: false })
    .click();
  await page.getByRole("cell", { name: "Số hóa đơn", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Áp dụng mã nghiệp vụ từ mẫu" })
    .click();
  await page.getByRole("cell", { name: "E42", exact: true }).first().waitFor();
  await page.screenshot({
    path: "output/qa/desktop-compare.png",
    fullPage: false,
  });
  await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await page.getByText("Đã lưu bản nháp trên máy.", { exact: true }).waitFor();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Xuất Excel nháp", exact: true })
    .click();
  const download = await downloadPromise;
  await download.saveAs("output/qa/To_khai_UI.xlsx");
  await page.getByRole("button", { name: "Xem tờ khai", exact: true }).click();
  await page.screenshot({
    path: "output/qa/desktop-preview.png",
    fullPage: false,
  });
  await page.pdf({
    path: "output/qa/To_khai_preview.pdf",
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  await page
    .getByRole("button", { name: "Thông tin chung", exact: false })
    .click();
  await page.screenshot({
    path: "output/qa/desktop-general-final.png",
    fullPage: false,
  });
  await page.getByRole("button", { name: "SEAL.jpg", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  assert.equal(
    await page
      .locator(".viewer img")
      .evaluate((i) => i.complete && i.naturalWidth > 0),
    true,
  );
  await page
    .getByRole("button", { name: "Đóng chứng từ", exact: true })
    .click();
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    JSON.stringify({
      ok: true,
      desktop: true,
      desktop: true,
      export: true,
      edit: true,
      compare: true,
      consoleErrors: errors,
    }),
  );
} catch (error) {
  await page.screenshot({ path: "output/qa/failure.png", fullPage: true });
  console.log(
    JSON.stringify({
      errors,
      body: (await page.locator("body").innerText()).slice(0, 3000),
    }),
  );
  throw error;
} finally {
  await browser.close();
}
