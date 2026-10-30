import test from "node:test";
import assert from "node:assert/strict";
import { reviewHsDirectWithChatgpt } from "../server/hs-review-chatgpt.js";
import { buildHsReviewWord } from "../server/hs-review-word.js";

test("chuẩn hóa dữ liệu bảng HS từ đúng conversation", async () => {
  const previousBaseUrl = process.env.AI_COMPAT_BASE_URL;
  const previousConversationUrl = process.env.HS_REVIEW_CHATGPT_CONVERSATION_URL;
  process.env.AI_COMPAT_BASE_URL = "http://gateway.local/v1";
  process.env.HS_REVIEW_CHATGPT_CONVERSATION_URL =
    "https://chatgpt.com/g/g-p-6ab40922a6988191a09ad3eca7435450-app-ai/c/6acc58a2-a93c-83ec-95f8-a8c19d9044e4";
  let requestBody;
  try {
    const result = await reviewHsDirectWithChatgpt({
      conversationId: "6acc58a2-a93c-83ec-95f8-a8c19d9044e4",
      items: [{ line: "5", description: "Bộ điều khiển động cơ 220V 400W", currentHs: "85371099" }],
      fetcher: async (_url, options) => {
        requestBody = JSON.parse(options.body);
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({
            rows: [{
              index: 0,
              proposedHs: "85044090",
              confidence: "Khá cao",
              reason: "Chức năng chính là biến đổi điện năng.",
              sources: [{ label: "Tài liệu kỹ thuật", url: "https://example.com/manual.pdf" }],
            }],
            summary: "Đề xuất đổi một dòng.",
          }) } }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    });
    assert.equal(requestBody.conversation_id, "6acc58a2-a93c-83ec-95f8-a8c19d9044e4");
    assert.equal(
      requestBody.conversation_url,
      "https://chatgpt.com/g/g-p-6ab40922a6988191a09ad3eca7435450-app-ai/c/6acc58a2-a93c-83ec-95f8-a8c19d9044e4",
    );
    assert.equal(requestBody.messages.length, 1);
    assert.equal(requestBody.messages[0].role, "user");
    assert.match(requestBody.messages[0].content, /không đi qua Gemini/i);
    assert.match(requestBody.messages[0].content, /Bộ điều khiển động cơ 220V 400W/);
    assert.doesNotMatch(requestBody.messages[0].content, /draft local|tariffCandidates|System instructions:/i);
    assert.equal(result.provider, "chatgpt-direct");
    assert.equal(result.direct, true);
    assert.equal(result.rows[0].result, "ĐỔI MÃ");
    assert.equal(result.rows[0].proposedHs, "85044090");
    assert.equal(result.rows[0].sources[0].url, "https://example.com/manual.pdf");
  } finally {
    if (previousBaseUrl === undefined) delete process.env.AI_COMPAT_BASE_URL;
    else process.env.AI_COMPAT_BASE_URL = previousBaseUrl;
    if (previousConversationUrl === undefined) delete process.env.HS_REVIEW_CHATGPT_CONVERSATION_URL;
    else process.env.HS_REVIEW_CHATGPT_CONVERSATION_URL = previousConversationUrl;
  }
});

test("tạo được tệp Word có dữ liệu tiếng Việt và hyperlink", async () => {
  const buffer = await buildHsReviewWord({
    generatedAt: new Date("2026-10-12T00:00:00.000Z"),
    rows: [{
      line: "1",
      description: "Trục vít kèm vòng bi",
      currentHs: "84831090",
      proposedHs: "84834090",
      result: "ĐỔI MÃ",
      confidence: "Cao",
      reason: "Hàng có bản chất là vít me bi.",
      sources: [{ label: "Tài liệu tham khảo", url: "https://example.com/ball-screw" }],
    }],
  });
  assert.ok(Buffer.isBuffer(buffer));
  assert.equal(buffer.subarray(0, 2).toString("ascii"), "PK");
  assert.ok(buffer.length > 5000);
});
