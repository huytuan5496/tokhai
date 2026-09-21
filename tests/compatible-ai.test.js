import test from "node:test";
import assert from "node:assert/strict";
import { extractCompatibleAI } from "../server/compatible-ai.js";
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
