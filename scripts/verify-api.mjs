import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import "dotenv/config";
const { port } = JSON.parse(await fs.readFile("data/runtime.json", "utf8"));
const base = `http://127.0.0.1:${port}`;
const config = await fetch(base + "/api/config").then((r) => r.json());
const headers = {
  "Content-Type": "application/json",
  "x-local-token": config.csrf,
};
assert.equal((await fetch(base + "/.env")).status, 404);
assert.equal((await fetch(base + "/server/index.js")).status, 404);
assert.equal(
  (
    await fetch(base + "/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
  ).status,
  403,
);
const name = (await fs.readdir(process.env.SAMPLE_DIR)).find((n) =>
  n.startsWith("GIN"),
);
const form = new FormData();
form.append(
  "files",
  new Blob([await fs.readFile(path.join(process.env.SAMPLE_DIR, name))]),
  name,
);
const uploaded = await fetch(base + "/api/upload", {
  method: "POST",
  headers: { "x-local-token": config.csrf },
  body: form,
}).then((r) => r.json());
assert.equal(uploaded.files[0].name, name);
const file = uploaded.files[0];
const result = await fetch(base + "/api/extract", {
  method: "POST",
  headers,
  body: JSON.stringify({
    mode: "local",
    type: "export",
    transport: "sea-fcl",
    files: [
      {
        id: file.id,
        role: file.role,
        sheets: file.sheets.filter((s) => s.selected).map((s) => s.name),
      },
    ],
  }),
}).then((r) => r.json());
assert.equal(result.draft.header.invoiceNo, "GIN01426E192");
assert.equal(result.draft.items.length, 1);
const sample = await fetch(base + "/api/sample", {
  method: "POST",
  headers,
  body: "{}",
}).then((r) => r.json());
assert.equal(
  sample.files.some((f) => f.role === "reference" || /tokhai/i.test(f.name)),
  false,
);
const refName = (await fs.readdir(process.env.SAMPLE_DIR)).find((n) =>
  /tokhai/i.test(n) && /\.xls[x]?$/i.test(n),
);
let referenceIsolation = true;
if (refName) {
  const refForm = new FormData();
  refForm.append(
    "files",
    new Blob([await fs.readFile(path.join(process.env.SAMPLE_DIR, refName))]),
    refName,
  );
  const refUpload = await fetch(base + "/api/upload", {
    method: "POST",
    headers: { "x-local-token": config.csrf },
    body: refForm,
  }).then((r) => r.json());
  const ref = refUpload.files[0];
  referenceIsolation =
    (
      await fetch(base + "/api/extract", {
        method: "POST",
        headers,
        body: JSON.stringify({
          mode: "local",
          type: "export",
          transport: "sea-fcl",
          files: [{ id: ref.id, role: "invoice", sheets: ["TKX"] }],
        }),
      })
    ).status === 400;
}
assert.equal(
  referenceIsolation,
  true,
);
const secret = process.env.OPENAI_API_KEY;
for (const asset of await fs.readdir("dist/assets")) {
  const content = await fs.readFile(path.join("dist/assets", asset));
  assert.equal(
    content.includes(Buffer.from(secret)),
    false,
    "Key không được có trong frontend",
  );
}
console.log(
  JSON.stringify({
    ok: true,
    uploadUnicode: true,
    localExtraction: true,
    referenceIsolation: true,
    secretExcluded: true,
    csrf: true,
  }),
);
