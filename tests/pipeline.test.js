import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import XLSX from "xlsx";
import { emptyDraft, emptyItem } from "../shared/model.js";
import { inspectFile, extractLocal } from "../server/documents.js";
import { runPipeline, suggestHsProduct } from "../server/pipeline.js";
import { draftSchema } from "../server/ai.js";
import { extractPriorityAI } from "../server/priority-ai.js";
import { applyHsKnowledge, findHsMatches, loadHsKnowledge, rememberHs } from "../server/hs-knowledge.js";
import { analyzePrincipalFunction, applyTariffHsAndTaxes, findTariffMatches } from "../server/hs-tariff.js";

process.env.TARIFF_XLSX_PATH = path.join(os.tmpdir(), "missing-tariff.xlsx");
process.env.TARIFF_CACHE_FILE = path.join(os.tmpdir(), "missing-tariff-cache.json");
process.env.HS_KNOWLEDGE_DIR = path.join(os.tmpdir(), "missing-hs-knowledge");

async function inputFiles() {
  const dir = process.env.INPUT_SAMPLE_DIR || path.join("data", "input-samples");
  const result = [];
  for (const name of await fs.readdir(dir)) {
    if (!/\.(xlsx?|pdf)$/i.test(name)) continue;
    const file = { id: name, name, buffer: await fs.readFile(path.join(dir, name)) };
    const meta = inspectFile(file);
    result.push({ ...file, role: meta.role, sheets: meta.sheets.filter((s) => s.selected).map((s) => s.name) });
  }
  return result;
}

test("bộ Input: chọn đúng Invoice/PL, đọc 87 dòng và tổng ô gộp", async () => {
  const files = await inputFiles();
  assert.deepEqual(files.find((f) => /xlsx$/.test(f.name)).sheets, ["INV", "PKL"]);
  const d = await extractLocal(files, "import", "sea-fcl");
  assert.equal(d.items.length, 87);
  assert.equal(d.header.invoiceNo, "HY20260819001A");
  assert.equal(d.header.invoiceDate, "2026-08-19");
  assert.equal(d.header.invoiceTotal, 198740.19);
  assert.equal(d.header.packages, 51);
  assert.equal(d.header.grossWeight, 4650);
  assert.equal(d.header.netWeight, 4108.58);
  assert.equal(d.items[0].unitPrice, 1.05391);
  assert.ok(d.evidence.every((e) => !e.source.includes("undefined")));
});

test("đọc local không gọi AI; mẫu đã biết vẫn gọi AI khi thiếu HS", async () => {
  const files = await inputFiles();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-trace-"));
  let calls = 0;
  const ai = async (selected, type, transport) => {
    calls++;
    const draft = await extractLocal(selected, type, transport);
    draft.mode = "ai";
    return draft;
  };
  const known = await runPipeline(files.filter((f) => /xlsx$/.test(f.name)), "import", "sea-fcl", { mode: "local", ai, directory });
  assert.equal(known.processing.route, "local");
  assert.equal(calls, 0);
  const fallback = await runPipeline(files.filter((f) => /xlsx$/.test(f.name)), "import", "sea-fcl", { ai, directory });
  assert.equal(fallback.processing.route, "ai");
  assert.equal(calls, 1);
  assert.ok(fallback.processing.reasons.some((r) => r.includes("87 dòng hàng cần AI gợi ý")));
  const names = await fs.readdir(directory);
  assert.equal(names.length, 1);
  const md = await fs.readFile(path.join(directory, names[0]), "utf8");
  assert.ok(md.includes('"status": "succeeded"'));
  assert.ok(md.includes("INV!H6"));
  assert.ok(md.includes("Chưa duyệt"));
  assert.ok(!md.includes("\uFFFD"));
});

test("HS AI có lý do, chưa duyệt; mã sai định dạng không được tự sửa thành mã khai", async () => {
  const files = await inputFiles();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-trace-"));
  const result = await runPipeline(files, "import", "sea-fcl", { directory, ai: async (f, t, tr) => {
    const d = await extractLocal(f, t, tr);
    d.items[0].hsCode = "85412900";
    d.items[0].reviewed = true;
    d.items[1].hsCode = "1234567890";
    return d;
  } });
  assert.equal(result.draft.items[0].hsCode, "85412900");
  assert.equal(result.draft.items[0].reviewed, false);
  assert.match(result.draft.items[0].hsReason, /AI gợi ý vì/);
  assert.equal(result.draft.items[1].hsCode, "");
  assert.match(result.draft.items[1].hsReason, /1234567890/);
  assert.ok(result.draft.items.every((i) => i.hsReason));
});

test("mã HS người dùng sửa tay được ưu tiên từ kho HS nội bộ", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-hs-"));
  process.env.HS_KNOWLEDGE_DIR = directory;
  await rememberHs({
    ...emptyItem(),
    code: "MIC-3300",
    model: "MIC 3300TL-X2(Pro)",
    description: "PV grid inverter",
    origin: "VN",
    hsCode: "85044090",
  });
  const draft = emptyDraft("export");
  draft.items.push({
    ...emptyItem(),
    code: "MIC-3300",
    model: "MIC 3300TL-X2(Pro)",
    description: "Solar grid inverter for PV system",
    origin: "VN",
  });
  const result = await applyHsKnowledge(draft);
  assert.equal(result.matches.length, 1);
  assert.equal(result.draft.items[0].hsCode, "85044090");
  assert.equal(result.draft.items[0].reviewed, false);
  assert.match(result.draft.items[0].hsReason, /Từng dùng HS này cho mặt hàng tương tự/);
});

test("kho HS nội bộ không được nhầm mã ngắn AP với chữ áp trong điện áp", () => {
  const entries = [{
    id: "ap-history",
    hsCode: "85362012",
    code: "AP",
    model: "",
    description: "Aptomat, bộ ngắt mạch tự động, dòng điện 25A, 600V",
    rawSample: "AP#&Aptomat, bộ ngắt mạch tự động, dòng điện 25A, 600V",
    origin: "CN",
    uses: 3,
  }];
  const item = {
    ...emptyItem(),
    code: "AP",
    description: "Tủ lưu trữ kem hàn thông minh, model SM-SE300P, điện áp AC 220V/50Hz, công suất 2,2kW",
  };
  const matches = findHsMatches(item, entries, 5, { reliableOnly: true });
  assert.equal(matches.length, 0);
});

test("mô tả bổ sung thuộc tính phụ không được phá core match của tên hàng", () => {
  const entries = [{
    id: "whiteboard-history",
    hsCode: "96100090",
    code: "",
    model: "",
    description: "Bảng trắng di động, dùng để viết kế hoạch sản xuất biến tần, mới 100%",
    rawSample: "Bảng trắng di động, dùng để viết kế hoạch sản xuất biến tần, mới 100%",
    origin: "CN",
    uses: 2,
  }];
  const item = {
    ...emptyItem(),
    description: "Bảng trắng di động",
    primaryDescription: "Bảng trắng di động",
    supplementalDescription: "có bánh xe",
  };
  const [match] = findHsMatches(item, entries, 5, { reliableOnly: true });
  assert.equal(match.hsCode, "96100090");
  assert.equal(match.strongMatch, true);
  assert.equal(match.matchKind, "description-phrase");
  assert.ok(match.score >= 0.8);
});

test("kho HS nội bộ vẫn ưu tiên khi mã hàng và model trùng chính xác", () => {
  const entries = [{
    id: "inverter-history",
    hsCode: "85044090",
    code: "MIC-3300",
    model: "MIC 3300TL-X2(Pro)",
    description: "PV grid inverter",
    origin: "VN",
    uses: 2,
  }];
  const item = {
    ...emptyItem(),
    code: "MIC-3300",
    model: "MIC 3300TL-X2(Pro)",
    description: "Solar grid inverter for PV system",
    origin: "VN",
  };
  const [match] = findHsMatches(item, entries, 5, { reliableOnly: true });
  assert.equal(match.hsCode, "85044090");
  assert.equal(match.strongMatch, true);
  assert.equal(match.matchKind, "exact-code-model");
});

test("lưu trùng HS người dùng xác nhận không làm phình kho nội bộ", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-hs-dedupe-"));
  process.env.HS_KNOWLEDGE_DIR = directory;
  const item = {
    ...emptyItem(),
    code: "WIRE-01",
    model: "HV-1000",
    description: "Dây điện cao áp",
    origin: "CN",
    hsCode: "85442011",
  };
  await rememberHs(item);
  await rememberHs(item);
  const entries = await loadHsKnowledge();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].uses, 2);
});

test("biểu thuế là nguồn HS và thuế ưu tiên sau kho nội bộ", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-tariff-"));
  const tariffPath = path.join(directory, "bieu-thue.xlsx");
  process.env.TARIFF_XLSX_PATH = tariffPath;
  process.env.TARIFF_CACHE_FILE = path.join(directory, "tariff-cache.json");
  const row = (values) => {
    const result = Array(104).fill("");
    Object.entries(values).forEach(([index, value]) => {
      result[Number(index)] = value;
    });
    return result;
  };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      row({ 5: "Mã hàng", 6: "Mô tả hàng hoá - Tiếng Việt", 7: "Mô tả hàng hoá - Tiếng Anh", 13: "NK ưu đãi", 16: "VAT" }),
      row({ 5: "8541", 6: "Thiết bị bán dẫn", 7: "Semiconductor devices" }),
      row({ 6: "- Tranzito", 7: "- Transistors" }),
      row({ 5: "85412900", 6: "- - Loại khác", 7: "- - Other", 13: "5", 16: "8/10" }),
    ]),
    "BT2026",
  );
  await fs.writeFile(tariffPath, XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
  const draft = emptyDraft("import");
  draft.header.invoiceTotal = 100;
  draft.header.incoterm = "CIF";
  draft.header.exchangeRate = 25000;
  draft.items.push({
    ...emptyItem(),
    description: "Semiconductor transistor",
    quantity: 10,
    unit: "PCE",
    amount: 100,
  });
  const result = await applyTariffHsAndTaxes(draft);
  assert.equal(result.matches.length, 1);
  assert.equal(result.draft.items[0].hsCode, "85412900");
  assert.equal(result.draft.items[0].exportTaxRate, 5);
  assert.equal(result.draft.items[0].vatTaxRate, 10);
  assert.equal(result.draft.items[0].taxableAmount, 2500000);
  assert.equal(result.draft.items[0].exportTaxAmount, 125000);
  assert.equal(result.draft.items[0].vatTaxAmount, 250000);
  assert.ok(result.draft.warnings.some((warning) => warning.includes("VAT nhiều mức")));
  const cacheText = await fs.readFile(process.env.TARIFF_CACHE_FILE, "utf8");
  assert.ok(cacheText.includes("85412900"));
  assert.ok(cacheText.includes("Loại khác của Tranzito"));
  process.env.TARIFF_XLSX_PATH = path.join(os.tmpdir(), "missing-tariff.xlsx");
  process.env.TARIFF_CACHE_FILE = path.join(os.tmpdir(), "missing-tariff-cache.json");
});

test("principal-function reasoning mở 8479 và không neo vào tủ làm lạnh", () => {
  const item = {
    ...emptyItem(),
    description: "Tủ lưu trữ kem hàn thông minh, model SM-SE300P, điện áp AC 220V/50Hz, công suất 2,2kW",
  };
  const profile = analyzePrincipalFunction(item);
  assert.equal(profile.domain, "solder-paste-management");
  assert.ok(profile.headingHypotheses.some((row) => row.heading === "8479"));
  assert.ok(profile.headingHypotheses.some((row) => row.heading === "8418"));
  assert.ok(profile.missingFacts.some((row) => row.includes("tạo lạnh")));
});

test("retrieval principal-function xếp 84798969 trên các mã tủ lạnh chuyên biệt sai bản chất", () => {
  const item = {
    ...emptyItem(),
    description: "Tủ lưu trữ kem hàn thông minh, model SM-SE300P, điện áp AC 220V/50Hz, công suất 2,2kW",
  };
  const tariff = {
    entries: [
      {
        hsCode: "84798969",
        descriptionVi: "- - - - Loại khác",
        descriptionEn: "- - - - Other",
        displayDescriptionVi: "- - - - Loại khác (thuộc nhánh 8479.89, loại hoạt động bằng điện)",
        searchText: "8479.89 other electrically operated machines and mechanical appliances",
      },
      {
        hsCode: "84186910",
        descriptionVi: "Thiết bị làm lạnh đồ uống",
        descriptionEn: "Beverage coolers",
        displayDescriptionVi: "Thiết bị làm lạnh đồ uống",
        searchText: "8418 beverage coolers thiết bị làm lạnh đồ uống",
      },
      {
        hsCode: "84181091",
        descriptionVi: "Quầy hàng, tủ bày hàng có thiết bị làm lạnh",
        descriptionEn: "Display counters show-cases incorporating refrigerating equipment",
        displayDescriptionVi: "Quầy hàng, tủ bày hàng có thiết bị làm lạnh",
        searchText: "8418 display counters show cases refrigerating equipment",
      },
    ],
  };
  const rows = findTariffMatches(item, tariff, 10, { minScore: 0 });
  assert.equal(rows[0].hsCode, "84798969");
  assert.equal(rows[0].principalFit, "strong");
  assert.ok((rows.find((row) => row.hsCode === "84186910")?.score || 0) < rows[0].score);
  assert.ok((rows.find((row) => row.hsCode === "84181091")?.score || 0) < rows[0].score);
});

test("vẫn tính tiền VAT khi thuế suất XNK đã có sẵn bằng 0", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-vat-existing-rate-"));
  const tariffPath = path.join(directory, "bieu-thue.xlsx");
  process.env.TARIFF_XLSX_PATH = tariffPath;
  process.env.TARIFF_CACHE_FILE = path.join(directory, "tariff-cache.json");
  const row = (values) => {
    const result = Array(104).fill("");
    Object.entries(values).forEach(([index, value]) => {
      result[Number(index)] = value;
    });
    return result;
  };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      row({ 5: "Mã hàng", 6: "Mô tả hàng hoá - Tiếng Việt", 7: "Mô tả hàng hoá - Tiếng Anh", 13: "NK ưu đãi", 16: "VAT" }),
      row({ 5: "85412900", 6: "Tranzito", 7: "Transistors", 13: "0", 16: "10" }),
    ]),
    "BT2026",
  );
  await fs.writeFile(tariffPath, XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
  const draft = emptyDraft("import");
  draft.header.invoiceTotal = 100;
  draft.header.incoterm = "CIF";
  draft.header.exchangeRate = 25000;
  draft.items.push({
    ...emptyItem(),
    description: "Transistors",
    hsCode: "85412900",
    exportTaxRate: 0,
    quantity: 10,
    amount: 100,
  });
  const result = await applyTariffHsAndTaxes(draft);
  assert.equal(result.draft.items[0].exportTaxRate, 0);
  assert.equal(result.draft.items[0].taxableAmount, 2500000);
  assert.equal(result.draft.items[0].exportTaxAmount, 0);
  assert.equal(result.draft.items[0].vatTaxRate, 10);
  assert.equal(result.draft.items[0].vatTaxAmount, 250000);
  process.env.TARIFF_XLSX_PATH = path.join(os.tmpdir(), "missing-tariff.xlsx");
  process.env.TARIFF_CACHE_FILE = path.join(os.tmpdir(), "missing-tariff-cache.json");
});

test("GPT gateway nhận ứng viên HS; nếu AI trả ngoài nguồn thì dùng ứng viên biểu thuế gần nhất", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-ai-candidates-"));
  process.env.HS_KNOWLEDGE_DIR = directory;
  const tariffPath = path.join(directory, "bieu-thue.xlsx");
  process.env.TARIFF_XLSX_PATH = tariffPath;
  process.env.TARIFF_CACHE_FILE = path.join(directory, "tariff-cache.json");
  process.env.AI_PROVIDER = "compatible";
  await rememberHs({
    ...emptyItem(),
    code: "INV-001",
    description: "semiconductor transistor",
    hsCode: "85412900",
  });
  const row = (values) => {
    const result = Array(104).fill("");
    Object.entries(values).forEach(([index, value]) => {
      result[Number(index)] = value;
    });
    return result;
  };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      row({ 5: "Mã hàng", 6: "Mô tả hàng hoá - Tiếng Việt", 7: "Mô tả hàng hoá - Tiếng Anh", 13: "NK ưu đãi" }),
      row({ 5: "85412900", 6: "Tranzito", 7: "Transistors", 13: "5" }),
    ]),
    "BT2026",
  );
  await fs.writeFile(tariffPath, XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
  const result = await runPipeline(await inputFiles(), "import", "sea-fcl", {
    directory,
    ai: async (files, type, transport, signal, onAttempt, context) => {
      assert.equal(context.localDraft.items[0].hsCode, "");
      assert.ok(context.hsKnowledge.some((entry) => entry.hsCode === "85412900"));
      assert.ok(context.tariffCandidates.some((entry) => entry.hsCode === "85412900"));
      const draft = structuredClone(context.localDraft);
      draft.items[0].hsCode = "99999999";
      draft.items[0].hsReason = "AI trả thử mã ngoài nguồn.";
      return draft;
    },
  });
  assert.equal(result.draft.items[0].hsCode, "85412900");
  assert.match(result.draft.items[0].hsReason, /biểu thuế cache/);
  assert.ok(result.draft.warnings.some((warning) => warning.includes("ngoài nguồn chuẩn")));
  process.env.AI_PROVIDER = "";
  process.env.TARIFF_XLSX_PATH = path.join(os.tmpdir(), "missing-tariff.xlsx");
  process.env.TARIFF_CACHE_FILE = path.join(os.tmpdir(), "missing-tariff-cache.json");
});

test("API lỗi vẫn giữ local và ghi mã lỗi an toàn, không ghi thông báo chứa khóa", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-trace-"));
  const result = await runPipeline(await inputFiles(), "import", "sea-fcl", {
    directory,
    ai: async () => { throw Object.assign(new Error("private-token-must-not-be-logged"), { code: "insufficient_quota", status: 429 }); },
  });
  assert.equal(result.processing.route, "local-fallback");
  assert.equal(result.draft.items.length, 87);
  const md = await fs.readFile(path.join(directory, (await fs.readdir(directory))[0]), "utf8");
  assert.ok(md.includes("insufficient_quota"));
  assert.ok(!md.includes("private-token-must-not-be-logged"));
});

test("mẫu lạ có tiêu đề Invoice không được coi là mẫu đã biết", async () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["INVOICE"], ["Hàng hóa", "Số lượng"], ["Thiết bị điện", 5]]), "Invoice");
  const file = { id: "new", name: "hoa-don-moi.xlsx", buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }), role: "invoice", sheets: ["Invoice"] };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-trace-"));
  let called = false;
  const result = await runPipeline([file], "import", "air", { directory, ai: async () => { called = true; throw new Error("Chưa cấu hình API"); } });
  assert.equal(called, true);
  assert.equal(result.draft.items.length, 0);
});

test("gợi ý một sản phẩm dùng luồng AI chung và thuế cache", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-product-lookup-"));
  const names = ["AI_PROVIDER", "TARIFF_XLSX_PATH", "TARIFF_CACHE_FILE", "HS_KNOWLEDGE_DIR", "HS_SUGGESTION_CACHE_FILE"];
  const previous = Object.fromEntries(names.map((key) => [key, process.env[key]]));
  try {
    process.env.AI_PROVIDER = "priority";
    process.env.TARIFF_XLSX_PATH = path.join(directory, "missing.xlsx");
    process.env.TARIFF_CACHE_FILE = path.join(directory, "tariff.json");
    process.env.HS_KNOWLEDGE_DIR = directory;
    process.env.HS_SUGGESTION_CACHE_FILE = path.join(directory, "suggestion-cache.json");
    await fs.writeFile(process.env.TARIFF_CACHE_FILE, JSON.stringify({ version: 4, entries: [{
      hsCode: "85044090", descriptionVi: "Bộ biến đổi điện", searchText: "solar inverter bộ biến đổi điện",
      importRate: 0, exportRate: 5, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026",
    }] }), "utf8");
    const events = [];
    let calls = 0;
    const ai = async (files, type, transport, signal, onAttempt, context) => {
      calls++;
      assert.equal(files.length, 0);
      assert.equal(context.localDraft.items.length, 1);
      assert.match(context.localDraft.items[0].description, /Solar inverter/);
      assert.match(context.localDraft.items[0].supplementalDescription, /PV grid-tie 5kW/);
      assert.ok(context.tariffCandidates.some((entry) => entry.hsCode === "85044090"));
      await onAttempt({ status: "group-request-sent", group: 1, groups: 1, itemCount: 1 });
      const draft = structuredClone(context.localDraft);
      Object.assign(draft.items[0], { hsCode: "85044090", hsReason: "Từng dùng HS này cho bộ biến đổi điện tương tự.", vatTaxRate: 99 });
      return draft;
    };
    const imported = await suggestHsProduct("Solar inverter", "import", { detail: "PV grid-tie 5kW dùng cho hệ thống điện mặt trời", ai, directory, onProgress: (e) => events.push(e) });
    assert.equal(imported.item.hsCode, "85044090");
    assert.equal(imported.candidates[0].hsCode, "85044090");
    assert.equal(imported.candidates[0].selected, true);
    assert.equal(imported.candidates[0].taxRate, 0);
    assert.equal(imported.item.exportTaxRate, 0);
    assert.equal(imported.item.vatTaxRate, 10);
    assert.equal(imported.tariff.vatRateRaw, "8/10");
    assert.match(imported.item.hsReason, /Từng dùng/);
    assert.equal(imported.item.taxableAmount, null);
    assert.ok(!imported.warnings.some((w) => w.includes("thiếu tỷ giá")));
    assert.ok(events.some((e) => e.status === "group-request-sent"));
    const cached = await suggestHsProduct("Solar inverter", "import", { detail: "PV grid-tie 5kW dùng cho hệ thống điện mặt trời", directory, ai: async () => { assert.fail("Kết quả cùng truy vấn phải lấy từ cache"); } });
    assert.equal(cached.item.hsCode, "85044090");
    assert.equal(cached.processing.cached, true);
    const exported = await suggestHsProduct("Solar inverter", "export", { detail: "PV grid-tie 5kW dùng cho hệ thống điện mặt trời", ai, directory });
    assert.equal(exported.item.exportTaxRate, 5);
    assert.equal(calls, 2);
    const failed = await suggestHsProduct("Solar inverter", "import", { directory, skipCache: true, ai: async () => { throw new Error("Không kết nối AI"); } });
    assert.equal(failed.processing.status, "failed");
    assert.equal(failed.item.hsCode, "");
    assert.equal(failed.item.vatTaxRate, null);
  } finally {
    for (const key of names) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});

test("lọc ứng viên biểu thuế đúng ngành hàng điện và không tự điền khi AI phân vân", async () => {
  const tariff = {
    entries: [
      { hsCode: "40011011", descriptionVi: "Mủ cao su cô đặc", descriptionEn: "", searchText: "cao su dây điện cao áp", importRate: 3, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026" },
      { hsCode: "85442011", descriptionVi: "Cáp đồng trục và dây dẫn điện cách điện", descriptionEn: "insulated electric cable", searchText: "dây dẫn điện cách điện điện áp cao cáp cable", importRate: 10, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026" },
      { hsCode: "85042111", descriptionVi: "Máy biến đổi đo lường", descriptionEn: "instrument transformer", searchText: "bộ biến đổi điện transformer", importRate: 5, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026" },
      { hsCode: "85044040", descriptionVi: "Bộ nghịch lưu", descriptionEn: "inverter", searchText: "bộ nghịch lưu inverter bộ biến đổi điện", importRate: 0, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026" },
    ],
  };
  assert.equal(findTariffMatches({ description: "dây điện cao áp" }, tariff, 1)[0].hsCode, "85442011");
  assert.equal(findTariffMatches({ description: "Bộ biến đổi điện solar inverter" }, tariff, 1)[0].hsCode, "85044040");

  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-product-fallback-"));
  const names = ["AI_PROVIDER", "TARIFF_XLSX_PATH", "TARIFF_CACHE_FILE", "HS_KNOWLEDGE_DIR", "HS_SUGGESTION_CACHE_FILE"];
  const previous = Object.fromEntries(names.map((key) => [key, process.env[key]]));
  try {
    process.env.AI_PROVIDER = "priority";
    process.env.TARIFF_XLSX_PATH = path.join(directory, "missing.xlsx");
    process.env.TARIFF_CACHE_FILE = path.join(directory, "tariff.json");
    process.env.HS_KNOWLEDGE_DIR = directory;
    process.env.HS_SUGGESTION_CACHE_FILE = path.join(directory, "suggestion-cache.json");
    await fs.writeFile(process.env.TARIFF_CACHE_FILE, JSON.stringify({ version: 4, entries: [tariff.entries[1]] }), "utf8");
    const result = await suggestHsProduct("dây điện cao áp", "import", {
      directory,
      ai: async (files, type, transport, signal, onAttempt, context) => {
        const draft = structuredClone(context.localDraft);
        draft.items[0].hsReason = "AI cần thêm thông tin điện áp và vật liệu.";
        return draft;
      },
    });
    assert.equal(result.item.hsCode, "");
    assert.ok(result.candidates.some((candidate) => candidate.hsCode === "85442011"));
    assert.ok(result.candidates.every((candidate) => candidate.selected || candidate.reason));
    assert.equal(result.item.exportTaxRate, null);
    assert.equal(result.item.vatTaxRate, null);
    assert.match(result.warnings.join("\n"), /để trống|chưa đủ căn cứ/i);
  } finally {
    for (const key of names) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});

test("Gemini priority dùng AI lập kế hoạch để mở rộng ứng viên biểu thuế trước khi chọn HS", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "customs-priority-plan-"));
  const names = ["TARIFF_XLSX_PATH", "TARIFF_CACHE_FILE"];
  const previous = Object.fromEntries(names.map((key) => [key, process.env[key]]));
  try {
    process.env.TARIFF_XLSX_PATH = path.join(directory, "missing.xlsx");
    process.env.TARIFF_CACHE_FILE = path.join(directory, "tariff.json");
    await fs.writeFile(process.env.TARIFF_CACHE_FILE, JSON.stringify({ version: 4, entries: [
      { hsCode: "40011011", descriptionVi: "Mủ cao su cô đặc", descriptionEn: "rubber latex", searchText: "cao su rubber", importRate: 3, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026" },
      { hsCode: "85442011", descriptionVi: "Cáp đồng trục và dây dẫn điện cách điện", descriptionEn: "insulated electrical cable", searchText: "insulated electrical cable dây dẫn điện cách điện", importRate: 10, vatRate: 10, vatRateRaw: "8/10", vatRateOptions: [8, 10], source: "BT2026" },
    ] }), "utf8");
    const draft = emptyDraft("import");
    draft.items.push({ ...emptyItem(), description: "HV wire harness" });
    const events = [];
    const bodies = [];
    const result = await extractPriorityAI([], "import", "sea-fcl", undefined, draftSchema, {
      keys: ["test-only-secret"],
      localDraft: draft,
      hsKnowledge: [],
      tariffCandidates: [],
      onAttempt: async (event) => events.push(event),
      fetcher: async (_, options) => {
        const body = JSON.parse(options.body);
        bodies.push(JSON.stringify(body));
        const text = bodies.length === 1
          ? JSON.stringify({ items: [{ index: 0, queries: ["insulated electrical cable"], keywords: ["wire", "cable", "electrical"], synonyms: ["dây dẫn điện", "cáp điện"], chapterHints: ["8544"] }] })
          : JSON.stringify({ items: [{ index: 0, hsCode: "85442011", hsReason: "AI chọn vì mô tả là dây/cáp điện cách điện." }], warnings: [] });
        return { ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }] }) };
      },
    });
    assert.equal(result.items[0].hsCode, "85442011");
    assert.ok(events.some((event) => event.status === "search-planned" && event.candidateCount >= 1));
    assert.ok(bodies[1].includes("85442011"));
  } finally {
    for (const key of names) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});

test("gợi ý sản phẩm từ chối tên rỗng hoặc quá dài trước khi gọi AI", async () => {
  const ai = async () => { assert.fail("Không được gọi AI với đầu vào sai"); };
  for (const value of ["", "   ", null, "a".repeat(2001)])
    await assert.rejects(suggestHsProduct(value, "import", { ai }), (error) => error.status === 400);
  await assert.rejects(suggestHsProduct("Thiết bị điện", "import", { detail: "a".repeat(4001), ai }), (error) => error.status === 400);
  await assert.rejects(suggestHsProduct("Thiết bị điện", "invalid", { ai }), (error) => error.status === 400);
});
