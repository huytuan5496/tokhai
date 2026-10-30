import test from "node:test";
import assert from "node:assert/strict";
import { extractCompatibleAI, extractCompatibleHsProjectDirect } from "../server/compatible-ai.js";
import { draftSchema } from "../server/ai.js";
import { emptyDraft, emptyItem } from "../shared/model.js";

test("endpoint compatible gọi chat completions và parse JSON tờ khai", async () => {
  process.env.AI_COMPAT_BASE_URL = "http://localhost:3000/v1";
  process.env.AI_COMPAT_AUTH = "basic";
  process.env.AI_COMPAT_USERNAME = "api";
  process.env.AI_COMPAT_API_KEY = "local-password";
  process.env.AI_COMPAT_MODEL = "local-chat";
  const draft = emptyDraft("import");
  draft.items.push({ ...emptyItem(), code: "A1", hsCode: "85412900", reviewed: true });
  const result = await extractCompatibleAI([], "import", "air", undefined, draftSchema, {
    fetcher: async (url, options) => {
      assert.equal(url, "http://localhost:3000/v1/chat/completions");
      assert.equal(
        options.headers.Authorization,
        `Basic ${Buffer.from("api:local-password").toString("base64")}`,
      );
      const body = JSON.parse(options.body);
      assert.equal(body.model, "local-chat");
      assert.equal(body.messages[0].role, "system");
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify(draft) } }],
        }),
      };
    },
  });
  assert.equal(result.mode, "ai");
  assert.equal(result.type, "import");
  assert.equal(result.transport, "air");
  assert.equal(result.items[0].reviewed, false);
});

test("tra một sản phẩm cho phép ChatGPT bác bỏ ứng viên local", async () => {
  process.env.AI_COMPAT_BASE_URL = "http://localhost:3000/v1";
  const draft = emptyDraft("import");
  draft.items.push({
    ...emptyItem(),
    description: "Vở viết 200 trang",
    primaryDescription: "Vở viết 200 trang",
  });
  let requestBody;
  const result = await extractCompatibleAI([], "import", "sea-fcl", undefined, draftSchema, {
    localDraft: draft,
    singleProductLookup: true,
    conversationId: "6acc58a2-a93c-83ec-95f8-a8c19d9044e4",
    tariffCandidates: [{ itemIndex: 0, hsCode: "96033000", descriptionVi: "Bút lông" }],
    fetcher: async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          items: [{ index: 0, hsCode: "48202000", hsReason: "Đây là vở ghi chép bằng giấy." }],
          warnings: [],
        }) } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  assert.equal(requestBody.conversation_id, "6acc58a2-a93c-83ec-95f8-a8c19d9044e4");
  assert.equal(requestBody.messages.length, 1);
  assert.equal(requestBody.messages[0].role, "user");
  assert.match(requestBody.messages[0].content, /có thể bác bỏ/i);
  assert.match(requestBody.messages[0].content, /không phải giới hạn mã được trả về/i);
  assert.doesNotMatch(requestBody.messages[0].content, /Danh sách mã HS được phép trả về/i);
  assert.equal(result.items[0].hsCode, "48202000");
});

test("hỏi trực tiếp Project gửi cả Conversation ID và URL của đoạn chat", async () => {
  process.env.AI_COMPAT_BASE_URL = "http://localhost:3000/v1";
  const conversationId = "6ae450c7-e150-83ec-9f1d-7999acfe986d";
  const conversationUrl =
    "https://chatgpt.com/g/g-p-6a9e1ea63dfc81919aaa98cabbd16f0a-kiem-tra-chung-tu/c/6ae450c7-e150-83ec-9f1d-7999acfe986d";
  let requestBody;

  const result = await extractCompatibleHsProjectDirect({
    description: "Vở viết 200 trang",
    conversationId,
    conversationUrl,
    fetcher: async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          hsCode: "48202000",
          hsReason: "Đã đối chiếu tài liệu trong Project.",
          missingFacts: [],
          warnings: [],
          sources: ["Biểu thuế XNK trong Project"],
        }) } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });

  assert.equal(requestBody.conversation_id, conversationId);
  assert.equal(requestBody.conversation_url, conversationUrl);
  assert.equal(result.hsCode, "48202000");
});
