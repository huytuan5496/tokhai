import "dotenv/config";
import express from "express";
import multer from "multer";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  inspectFile,
  readReference,
  readBook,
  sheetText,
} from "./documents.js";
import { clientDraftSchema } from "./ai.js";
import { askDocuments } from "./ask.js";
import { runPipeline, suggestHsProduct } from "./pipeline.js";
import { aiConfig } from "./ai-config.js";
import { exportWorkbook } from "./export.js";
import { compare } from "./compare.js";
import { validateDraft } from "../shared/model.js";
import { findHsMatches, loadHsKnowledge, rememberHs } from "./hs-knowledge.js";
import { enrichTariffItem } from "./hs-tariff.js";
import { getAllReferenceDocs, findDocById } from "./reference-docs.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = express();
const csrf = crypto.randomBytes(32).toString("hex");
const files = new Map();
const dataDir = path.join(root, "data");
await fs.mkdir(dataDir, { recursive: true });
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (!["127.0.0.1", "localhost", "[::1]"].includes(req.hostname))
    return res.status(403).json({ error: "Chỉ cho phép truy cập local." });
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'self' blob:; object-src 'self'; base-uri 'self'; frame-ancestors 'self'",
  });
  if (
    !["GET", "HEAD"].includes(req.method) &&
    (req.get("x-local-token") !== csrf ||
      (req.get("origin") && req.get("origin") !== `http://${req.get("host")}`))
  )
    return res
      .status(403)
      .json({ error: "Phiên local không hợp lệ. Tải lại trang." });
  next();
});
app.use(express.json({ limit: "3mb" }));
const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 12 },
  fileFilter(req, file, cb) {
    cb(null, /\.(pdf|xlsx?|png|jpe?g|webp)$/i.test(file.originalname));
  },
});
const publicFile = (f) => inspectFile(f);
const localPath = (value) => {
  const text = String(value || "").trim();
  if (!text) return "";
  return path.isAbsolute(text) ? text : path.join(root, text);
};
async function register(buffer, name) {
  if (
    files.size >= 60 ||
    [...files.values()].reduce((s, f) => s + f.buffer.length, 0) +
      buffer.length >
      80 * 1024 * 1024
  )
    throw Object.assign(
      new Error(
        "Đã đạt giới hạn 80 MB / 60 tệp của phiên. Khởi động lại ứng dụng để xóa bộ nhớ tệp.",
      ),
      { status: 400 },
    );
  const f = { id: crypto.randomUUID(), name: path.basename(name), buffer };
  const info = publicFile(f);
  files.set(f.id, f);
  return info;
}
app.get("/api/config", (req, res) =>
  res.json({
    csrf,
    ...aiConfig(),
  }),
);
app.post("/api/sample", async (req, res) => {
  const dir = localPath(process.env.SAMPLE_DIR);
  if (!dir)
    throw Object.assign(new Error("Chưa cấu hình SAMPLE_DIR trong .env."), {
      status: 400,
    });
  const names = (await fs.readdir(dir)).filter((n) =>
    /\.(pdf|xlsx?|jpe?g|png|webp)$/i.test(n) && !/tokhai/i.test(n),
  );
  const result = [];
  for (const name of names) {
    const existing = [...files.values()].find(
      (f) => f.samplePath === path.join(dir, name),
    );
    if (existing) {
      result.push(publicFile(existing));
      continue;
    }
    const info = await register(await fs.readFile(path.join(dir, name)), name);
    files.get(info.id).samplePath = path.join(dir, name);
    result.push(info);
  }
  res.json({ files: result });
});
app.post("/api/upload", uploader.array("files"), async (req, res) => {
  if (!req.files?.length)
    throw Object.assign(new Error("Chọn PDF, Excel hoặc ảnh JPG/PNG/WebP."), {
      status: 400,
    });
  const result = [];
  for (const f of req.files) {
    const decoded = Buffer.from(f.originalname, "latin1").toString("utf8");
    result.push(
      await register(
        f.buffer,
        decoded.includes("\uFFFD") ? f.originalname : decoded,
      ),
    );
  }
  res.json({ files: result });
});
app.get("/api/files/:id", (req, res) => {
  const f = files.get(req.params.id);
  if (!f) return res.sendStatus(404);
  if (/\.xlsx?$/i.test(f.name)) {
    const book = readBook(f.buffer);
    const sheet = req.query.sheet || book.SheetNames[0];
    return res.json({ text: sheetText(book, [sheet]) });
  }
  const ext = path.extname(f.name).toLowerCase();
  res
    .type(
      ext === ".pdf"
        ? "application/pdf"
        : ext === ".png"
          ? "image/png"
          : ext === ".webp"
            ? "image/webp"
            : "image/jpeg",
    )
    .send(f.buffer);
});
function getInput(body) {
  if (
    !["export", "import"].includes(body.type) ||
    !["sea-fcl", "sea-lcl", "air"].includes(body.transport)
  )
    throw Object.assign(new Error("Loại tờ khai hoặc vận tải không hợp lệ."), {
      status: 400,
    });
  if (
    !Array.isArray(body.files) ||
    !body.files.length ||
    body.files.length > 12
  )
    throw Object.assign(new Error("Chọn từ 1 đến 12 chứng từ đầu vào."), {
      status: 400,
    });
  const seen = new Set();
  return body.files
    .filter((f) => f.role !== "reference" && f.role !== "ignore")
    .map((selection) => {
      const f = files.get(selection.id);
      if (!f || seen.has(f.id))
        throw Object.assign(
          new Error("Tệp không tồn tại hoặc bị chọn trùng. Nạp lại chứng từ."),
          { status: 400 },
        );
      seen.add(f.id);
      if (f.id === body.referenceId || /tokhai/i.test(f.name))
        throw Object.assign(
          new Error(
            "Tờ khai hoàn thiện chỉ được dùng để đối chiếu, không dùng làm đầu vào AI.",
          ),
          { status: 400 },
        );
      if (
        !["invoice", "booking", "container", "seal", "other"].includes(
          selection.role,
        )
      )
        throw Object.assign(new Error("Vai trò chứng từ không hợp lệ."), {
          status: 400,
        });
      if (/\.xlsx?$/i.test(f.name)) {
        const book = readBook(f.buffer);
        if (
          !Array.isArray(selection.sheets) ||
          !selection.sheets.length ||
          selection.sheets.some((s) => typeof s !== "string" || !book.Sheets[s])
        )
          throw Object.assign(new Error(`Chọn sheet đầu vào cho ${f.name}.`), {
            status: 400,
          });
        if (book.Sheets.TKX || book.Sheets.TKN)
          throw Object.assign(
            new Error(
              "Workbook tờ khai Hải quan không được dùng làm nguồn trích xuất.",
            ),
            { status: 400 },
          );
      }
      return { ...f, role: selection.role, sheets: selection.sheets };
    });
}
let aiBusy = false;
const extractProgress = new Map();
app.get("/api/extract-progress/:id", (req, res) => {
  res.json(extractProgress.get(req.params.id) || { stage: "unknown", message: "Đang chờ trạng thái xử lý..." });
});
app.post("/api/extract", async (req, res) => {
  const input = getInput(req.body);
  if (!input.length)
    throw Object.assign(new Error("Chưa chọn chứng từ đầu vào."), {
      status: 400,
    });
  if (!["local", "auto", "ai"].includes(req.body.mode))
    throw Object.assign(new Error("Chế độ đọc không hợp lệ."), { status: 400 });
  if (aiBusy)
    throw Object.assign(
      new Error("Đang xử lý một lượt AI. Chờ hoàn tất trước khi gửi lại."),
      { status: 409 },
    );
  aiBusy = true;
  const progressId = typeof req.body.progressId === "string" ? req.body.progressId : "";
  const updateProgress = (event) => {
    if (!progressId) return;
    const current = extractProgress.get(progressId) || {};
    extractProgress.set(progressId, {
      ...current,
      ...event,
      updatedAt: new Date().toISOString(),
    });
  };
  updateProgress({ stage: "started", message: "Đang đọc chứng từ..." });
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });
  try {
    res.json(await runPipeline(input, req.body.type, req.body.transport, {
      mode: req.body.mode, signal: controller.signal, onProgress: updateProgress,
    }));
    updateProgress({ stage: "completed", message: "Đã hoàn tất xử lý AI." });
  } finally {
    aiBusy = false;
    if (progressId) setTimeout(() => extractProgress.delete(progressId), 10 * 60 * 1000).unref?.();
  }
});
app.post("/api/hs-suggest", async (req, res) => {
  const { description, detail = "", type = "import", progressId = "" } = req.body;
  if (typeof description !== "string" || !description.trim() || description.trim().length > 2000 || !["import", "export"].includes(type))
    return res.status(400).json({ error: "Nhập tên sản phẩm từ 1 đến 2.000 ký tự và chọn loại xuất/nhập khẩu." });
  if (typeof detail !== "string" || detail.length > 4000)
    return res.status(400).json({ error: "Mô tả bổ sung tối đa 4.000 ký tự." });
  if (typeof progressId !== "string" || progressId.length > 100)
    return res.status(400).json({ error: "Mã tiến độ không hợp lệ." });
  if (aiBusy) return res.status(409).json({ error: "Đang xử lý một lượt AI. Chờ hoàn tất trước khi gửi lại." });
  aiBusy = true;
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  const onProgress = (event) => {
    if (!progressId) return;
    const current = extractProgress.get(progressId) || {};
    extractProgress.set(progressId, { ...current, ...event,
      message: event.message || (["started", "priority-gemini-request-sent"].includes(event.status)
        ? "Đã gửi yêu cầu kiểm tra mã HS; đang chờ AI trả lời..."
        : current.message || "Đang chờ AI trả lời..."), updatedAt: new Date().toISOString() });
  };
  try {
    onProgress({ stage: "started", message: "Đang chuẩn bị dữ liệu để gợi ý mã HS và thuế..." });
    const result = await suggestHsProduct(description, type, { detail, signal: controller.signal, onProgress });
    res.json(result);
    onProgress({ stage: "completed", message: result.processing.status === "succeeded" ? "Đã nhận kết quả gợi ý." : "AI chưa hoàn tất gợi ý." });
  } finally {
    aiBusy = false;
    if (progressId) setTimeout(() => extractProgress.delete(progressId), 10 * 60 * 1000).unref?.();
  }
});
app.post("/api/ask", async (req, res) => {
  const { question } = req.body;
  if (typeof question !== "string" || !question.trim() || question.trim().length > 2000)
    return res.status(400).json({ error: "Nhập câu hỏi từ 1 đến 2.000 ký tự." });
  if (aiBusy)
    return res.status(409).json({ error: "Đang xử lý một lượt AI. Chờ hoàn tất trước khi hỏi tiếp." });
  aiBusy = true;
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    res.json(await askDocuments(question, { signal: controller.signal }));
  } finally {
    aiBusy = false;
  }
});
function ref(id) {
  if (!id) return null;
  const file = files.get(id);
  if (!file)
    throw Object.assign(new Error("Nạp lại tờ khai mẫu để đối chiếu."), {
      status: 400,
    });
  return readReference(file);
}
app.post("/api/compare", (req, res) => {
  const draft = clientDraftSchema.parse(req.body.draft);
  const reference = ref(req.body.referenceId);
  res.json({
    reference,
    rows: compare(draft, reference),
    issues: validateDraft(draft),
  });
});
app.post("/api/export", async (req, res) => {
  const draft = clientDraftSchema.parse(req.body.draft);
  const reference = ref(req.body.referenceId);
  const buffer = await exportWorkbook(draft, reference);
  res
    .set(
      "Content-Disposition",
      `attachment; filename="To_khai_nhap_${String(draft.header.invoiceNo || "moi").replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx"`,
    )
    .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .send(Buffer.from(buffer));
});
app.get("/api/hs-knowledge", async (req, res) => {
  const entries = await loadHsKnowledge();
  const query = String(req.query.query || "").trim();
  res.json({
    entries: query
      ? findHsMatches({ description: query }, entries, 20)
      : entries.slice(0, 100),
  });
});
app.post("/api/hs-knowledge", async (req, res) => {
  const item = req.body?.item;
  if (!item || typeof item !== "object")
    throw Object.assign(new Error("Thiếu thông tin mặt hàng để lưu HS."), {
      status: 400,
    });
  const before = await loadHsKnowledge();
  const entry = await rememberHs(item, {
    source: req.body?.source,
    note: req.body?.note,
  });
  res.json({
    entry,
    duplicate: before.some((existing) => existing.id === entry.id),
  });
});
app.post("/api/tariff-item", async (req, res) => {
  const draft = clientDraftSchema.parse(req.body?.draft);
  const index = Number(req.body?.index);
  if (!Number.isInteger(index) || index < 0 || index >= draft.items.length)
    throw Object.assign(new Error("Dòng hàng không hợp lệ."), { status: 400 });
  res.json(await enrichTariffItem(draft, index));
});
app.get("/api/drafts", async (req, res) => {
  const names = (await fs.readdir(dataDir)).filter((n) =>
    /^draft-[a-f0-9-]+\.json$/.test(n),
  );
  const drafts = [];
  for (const name of names) {
    try {
      const saved = JSON.parse(
        await fs.readFile(path.join(dataDir, name), "utf8"),
      );
      drafts.push({
        id: saved.id,
        updatedAt: saved.updatedAt,
        invoiceNo: saved.draft.header.invoiceNo,
        type: saved.draft.type,
      });
    } catch {
      /* Skip an externally damaged draft without blocking the list. */
    }
  }
  res.json({
    drafts: drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  });
});
app.get("/api/drafts/:id", async (req, res) => {
  if (!/^[a-f0-9-]{36}$/.test(req.params.id)) return res.sendStatus(400);
  res
    .type("json")
    .send(
      await fs.readFile(
        path.join(dataDir, `draft-${req.params.id}.json`),
        "utf8",
      ),
    );
});
app.post("/api/drafts", async (req, res) => {
  const draft = clientDraftSchema.parse(req.body.draft);
  const id = crypto.randomUUID();
  const saved = { id, updatedAt: new Date().toISOString(), draft };
  const target = path.join(dataDir, `draft-${id}.json`);
  const temp = target + ".tmp";
  await fs.writeFile(temp, JSON.stringify(saved, null, 2), "utf8");
  await fs.rename(temp, target);
  res.json(saved);
});
app.get("/api/reference-docs", (req, res) => {
  const docs = getAllReferenceDocs();
  res.json({ docs });
});
app.get("/api/reference-docs/download", async (req, res) => {
  const id = String(req.query.id || "");
  const doc = findDocById(id);
  if (!doc || !doc.fullPath) return res.status(404).json({ error: "Không tìm thấy tài liệu." });
  try {
    await fs.access(doc.fullPath);
  } catch {
    return res.status(404).json({ error: "Tệp tài liệu không tồn tại trên máy." });
  }
  const filename = doc.name;
  res.download(doc.fullPath, filename);
});
app.get("/api/reference-docs/view", async (req, res) => {
  const id = String(req.query.id || "");
  const doc = findDocById(id);
  if (!doc || !doc.fullPath) return res.status(404).json({ error: "Không tìm thấy tài liệu." });
  try {
    await fs.access(doc.fullPath);
  } catch {
    return res.status(404).json({ error: "Tệp tài liệu không tồn tại trên máy." });
  }
  const ext = path.extname(doc.fullPath).toLowerCase();
  if (ext === ".pdf") {
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.name)}"`,
    });
    return res.sendFile(path.resolve(doc.fullPath));
  } else if (ext === ".md" || ext === ".json") {
    const text = await fs.readFile(doc.fullPath, "utf8");
    res.type(ext === ".json" ? "application/json" : "text/plain; charset=utf-8").send(text);
  } else if (ext === ".xlsx" || ext === ".xls") {
    const buffer = await fs.readFile(doc.fullPath);
    const book = readBook(buffer);
    const sheet = req.query.sheet || book.SheetNames[0];
    res.json({
      name: doc.name,
      sheets: book.SheetNames.map((s) => ({ name: s })),
      selectedSheet: sheet,
      text: sheetText(book, [sheet]),
    });
  } else {
    res.sendFile(path.resolve(doc.fullPath));
  }
});
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Không tìm thấy API." }),
);
app.use(
  express.static(path.join(root, "dist"), {
    dotfiles: "deny",
    index: "index.html",
  }),
);
app.use((req, res, next) => {
  if (req.method !== "GET" || !req.accepts("html")) return next();
  res.sendFile(path.join(root, "dist", "index.html"));
});
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.name === "ZodError"
      ? 400
      : error instanceof multer.MulterError
        ? 400
        : error.status >= 400 && error.status < 600
          ? error.status
          : 500;
  const messages = {
    401: "API key không hợp lệ hoặc đã bị thu hồi. Cập nhật .env rồi khởi động lại.",
    429: "AI từ chối vì hạn mức hoặc tốc độ gọi. Kiểm tra billing API; bạn vẫn có thể dùng Đọc local.",
    403: "Không có quyền truy cập model hoặc API.",
    502: "Không kết nối được nhà cung cấp AI.",
  };
  const safe =
    status === 500
      ? "Không xử lý được yêu cầu. Kiểm tra cấu trúc chứng từ hoặc thử lại."
      : error.name === "ZodError"
        ? "Dữ liệu tờ khai không đúng cấu trúc. Kiểm tra các trường số và dòng hàng."
        : error.message;
  console.error(
    `Yêu cầu thất bại (${status}, ${error.code || error.name || "Error"}).`,
  );
  const quotaError = [
    "credit_balance_exhausted",
    "insufficient_quota",
  ].includes(error.code);
  res.status(status).json({
    error: quotaError
      ? "Tài khoản API đã hết số dư / hạn mức (credit_balance_exhausted). Nạp số dư trong OpenAI Platform để dùng AI. Đọc local vẫn hoạt động."
      : messages[status] || safe,
  });
});
let port = Number(process.env.PORT) || 4173;
function listen() {
  const server = app.listen(port, "127.0.0.1", async () => {
    await fs.writeFile(
      path.join(dataDir, "runtime.json"),
      JSON.stringify({ port, pid: process.pid }),
    );
    console.log(`Tờ khai local đang chạy tại http://127.0.0.1:${port}`);
  });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE" && port < 4200) {
      port++;
      listen();
    } else {
      console.error("Không khởi động được máy chủ local.");
      process.exit(1);
    }
  });
}
listen();
