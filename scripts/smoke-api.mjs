import fs from "node:fs/promises";
const { port } = JSON.parse(await fs.readFile("data/runtime.json", "utf8"));
const base = `http://127.0.0.1:${port}`;
const config = await fetch(base + "/api/config").then((r) => r.json());
async function post(url, body) {
  const r = await fetch(base + url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-local-token": config.csrf,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    console.log(
      JSON.stringify({
        step: url,
        status: r.status,
        error: (await r.json()).error,
      }),
    );
    process.exitCode = 1;
    return null;
  }
  return r;
}
const sample = await (await post("/api/sample", {})).json();
const payload = {
  type: "export",
  transport: "sea-fcl",
  mode: "ai",
  files: sample.files.map((f) => ({
    id: f.id,
    role: f.role,
    sheets: f.sheets.filter((s) => s.selected).map((s) => s.name),
  })),
};
const response = await post("/api/extract", payload);
if (response) {
  const { draft } = await response.json();
  const compared = await (await post("/api/compare", { draft })).json();
  await post("/api/drafts", { draft });
  const xlsx = await post("/api/export", { draft });
  await fs.mkdir("output", { recursive: true });
  await fs.writeFile(
    "output/To_khai_nhap_GRW_AI.xlsx",
    Buffer.from(await xlsx.arrayBuffer()),
  );
  await fs.writeFile(
    "output/ai-verification.json",
    JSON.stringify({ draft, comparison: compared }, null, 2),
    "utf8",
  );
  console.log(
    JSON.stringify(
      {
        invoice: draft.header.invoiceNo,
        items: draft.items.length,
        quantity: draft.items[0]?.quantity,
        amount: draft.header.invoiceTotal,
        containers: draft.containers,
        warnings: draft.warnings,
        matches: compared.rows.filter((r) => r.status === "match").length,
        total: compared.rows.length,
      },
      null,
      2,
    ),
  );
}
