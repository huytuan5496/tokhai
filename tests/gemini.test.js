import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "xlsx";
import { geminiBody, extractGemini } from "../server/gemini.js";
import { draftSchema } from "../server/ai.js";
import { emptyDraft, emptyItem } from "../shared/model.js";

test("gợi ý không có tệp vẫn gửi tên sản phẩm và biểu thuế đến Gemini", () => {
  const localDraft = emptyDraft("import");
  localDraft.items.push({ ...emptyItem(), description: "Bộ biến đổi điện" });
  const body = geminiBody([], "import", "sea-fcl", draftSchema, { localDraft, tariffCandidates: [{ hsCode: "85044090" }] });
  const text = body.contents[0].parts.map((part) => part.text).join("\n");
  assert.ok(text.includes("Bộ biến đổi điện"));
  assert.ok(text.includes("85044090"));
});

test("Gemini thử lại 503 có giới hạn, ghi từng lượt và tôn trọng Retry-After", async () => {
  let calls = 0;
  const waits = [], events = [];
  const result = await extractGemini([], "import", "air", undefined, draftSchema, {
    key: "test-only-secret", pause: async (ms) => { waits.push(ms); }, onAttempt: async (e) => { events.push(e); },
    fetcher: async () => ++calls < 3
      ? { ok: false, status: 503, headers: { get: () => "5" }, json: async () => ({ error: { status: "UNAVAILABLE" } }) }
      : { ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(emptyDraft()) }] } }] }) },
  });
  assert.equal(result.mode, "ai");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [5000, 5000]);
  assert.equal(events.length, 6);
  assert.equal(events.at(-1).status, "succeeded");
});

test("Gemini không lặp vô hạn hoặc thử lại lỗi quyền/hạn mức; hủy khi đang chờ", async () => {
  for (const status of [400, 401, 403, 429, 503]) {
    let calls = 0;
    await assert.rejects(extractGemini([], "import", "air", undefined, draftSchema, {
      key: "test-only-secret", pause: async () => {},
      fetcher: async () => { calls++; return { ok: false, status, json: async () => ({ error: { status: "TEST_ERROR" } }) }; },
    }));
    assert.equal(calls, status === 503 ? 3 : 1);
  }
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(extractGemini([], "import", "air", controller.signal, draftSchema, {
    key: "test-only-secret", pause: async (_, signal) => { controller.abort(); signal.throwIfAborted(); },
    fetcher: async () => { calls++; return { ok: false, status: 503, json: async () => ({ error: { status: "UNAVAILABLE" } }) }; },
  }));
  assert.equal(calls, 1);
});

test("Gemini thử key tiếp theo khi key trước bị từ chối hoặc hết hạn mức", async () => {
  const usedKeys = [], events = [];
  const result = await extractGemini([], "import", "air", undefined, draftSchema, {
    keys: ["bad-key", "good-key"],
    onAttempt: async (e) => events.push(e),
    fetcher: async (_, options) => {
      usedKeys.push(options.headers["x-goog-api-key"]);
      if (usedKeys.length === 1)
        return { ok: false, status: 429, headers: { get: () => "" }, json: async () => ({ error: { status: "RESOURCE_EXHAUSTED" } }) };
      return { ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(emptyDraft()) }] } }] }) };
    },
  });
  assert.equal(result.mode, "ai");
  assert.deepEqual(usedKeys, ["bad-key", "good-key"]);
  assert.equal(events.find((e) => e.status === "failed").keyIndex, 1);
  assert.equal(events.at(-1).keyIndex, 2);
});

test("Gemini chỉ gửi sheet đã chọn và dùng inlineData cho PDF/ảnh", () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Hóa đơn thử nghiệm"]]), "Invoice");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Không gửi nội dung này"]]), "Old");
  const body = geminiBody([
    { name: "hoa-don.xlsx", role: "invoice", sheets: ["Invoice"], buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) },
    { name: "van-don.pdf", role: "booking", buffer: Buffer.from("PDF test") },
    { name: "container.png", role: "container", buffer: Buffer.from("image test") },
  ], "import", "sea-fcl", draftSchema);
  assert.ok(JSON.stringify(body).includes("Hóa đơn thử nghiệm"));
  assert.ok(!JSON.stringify(body).includes("Không gửi nội dung này"));
  const binaries = body.contents[0].parts.filter((p) => p.inlineData);
  assert.deepEqual(binaries.map((p) => p.inlineData.mimeType), ["application/pdf", "image/png"]);
  assert.ok(body.generationConfig.responseJsonSchema.properties.header);
  assert.throws(() => geminiBody([{ name: "ToKhai.xls", role: "reference" }], "import", "air", draftSchema));
});

test("Gemini giữ khóa trong header, xác thực JSON và bỏ cờ đã duyệt của AI", async () => {
  const draft = emptyDraft();
  draft.items.push({ ...emptyItem(), reviewed: true });
  const result = await extractGemini([], "import", "air", undefined, draftSchema, {
    key: "test-only-secret", model: "gemini-2.5-flash",
    fetcher: async (url, options) => {
      assert.ok(!url.includes("test-only-secret"));
      assert.equal(options.headers["x-goog-api-key"], "test-only-secret");
      return { ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(draft) }] } }] }) };
    },
  });
  assert.equal(result.type, "import");
  assert.equal(result.transport, "air");
  assert.equal(result.items[0].reviewed, false);
  assert.equal(result.mode, "ai");
});

test("Gemini không trả lỗi thô và không nhận JSON thiếu hoặc bị cắt", async () => {
  const cases = [
    { ok: false, status: 403, data: { error: { message: "test-only-secret", status: "PERMISSION_DENIED" } }, code: "PERMISSION_DENIED" },
    { ok: true, data: { candidates: [{ finishReason: "MAX_TOKENS" }] }, code: "INCOMPLETE_RESPONSE" },
    { ok: true, data: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }] }, code: "INVALID_AI_OUTPUT" },
  ];
  for (const c of cases) await assert.rejects(extractGemini([], "import", "air", undefined, draftSchema, {
    key: "test-only-secret", fetcher: async () => ({ ok: c.ok, status: c.status, json: async () => c.data }),
  }), (e) => e.code === c.code && !e.message.includes("test-only-secret"));
});

test("Gemini truyền tín hiệu hủy và không gọi mạng khi thiếu key", async () => {
  let called = false;
  await assert.rejects(extractGemini([], "import", "air", undefined, draftSchema, { key: "", fetcher: async () => { called = true; } }));
  assert.equal(called, false);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(extractGemini([], "import", "air", controller.signal, draftSchema, {
    key: "test-only-secret", fetcher: async (_, options) => { options.signal.throwIfAborted(); },
  }));
});
