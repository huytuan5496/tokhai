#!/usr/bin/env node
// MCP server local: doc/ghi file va chay lenh trong mot thu muc.
// Mac dinh thu muc goc la thu muc cha cua chinh file nay.
import { exec } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.MCP_ROOT || path.join(here, ".."));
const NAME = process.env.MCP_NAME || "mcp-local";
const PORT = Number(process.env.MCP_PORT || 8848);
const TIMEOUT = 120000;
const MAX = 400000;

const text = (value) => ({ content: [{ type: "text", text: String(value) }] });
const fail = (value) => ({ content: [{ type: "text", text: String(value) }], isError: true });
const rel = (target) => path.relative(ROOT, target) || ".";

// Chan thoat khoi thu muc goc, ke ca qua symlink.
async function resolve(input) {
  const target = path.resolve(ROOT, String(input ?? "."));
  const real = await fs.realpath(target).catch(() => target);
  for (const candidate of [target, real]) {
    const r = path.relative(ROOT, candidate);
    if (r.startsWith("..") || path.isAbsolute(r))
      throw new Error(`Đường dẫn nằm ngoài thư mục gốc (${ROOT}).`);
  }
  return real;
}

async function walk(dir, depth, out) {
  if (depth < 0 || out.length > 5000) return;
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    out.push({ path: rel(full), dir: entry.isDirectory() });
    if (entry.isDirectory()) await walk(full, depth - 1, out);
  }
}

const run = (fn) => async (args) => {
  try {
    return await fn(args);
  } catch (error) {
    return fail(error.message);
  }
};

function build() {
  const server = new McpServer({ name: NAME, version: "1.0.0" });

  server.registerTool(
    "list_directory",
    {
      description: `Liệt kê file và thư mục con trong ${ROOT}. Bỏ qua node_modules và .git.`,
      inputSchema: { path: z.string().default("."), depth: z.number().int().min(0).max(6).default(1) },
    },
    run(async ({ path: input, depth }) => {
      const out = [];
      await walk(await resolve(input), depth, out);
      return text(out.map((e) => (e.dir ? "[DIR] " : "      ") + e.path).join("\n") || "(rỗng)");
    }),
  );

  server.registerTool(
    "read_file",
    {
      description: "Đọc nội dung một file văn bản.",
      inputSchema: { path: z.string() },
    },
    run(async ({ path: input }) => {
      const body = await fs.readFile(await resolve(input), "utf8");
      return text(body.length > MAX ? body.slice(0, MAX) + "\n... (đã cắt)" : body);
    }),
  );

  server.registerTool(
    "write_file",
    {
      description: "Ghi đè hoặc tạo file văn bản, tự tạo thư mục cha.",
      inputSchema: { path: z.string(), content: z.string() },
    },
    run(async ({ path: input, content }) => {
      const file = await resolve(input);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, content, "utf8");
      return text(`Đã ghi ${Buffer.byteLength(content, "utf8")} byte vào ${rel(file)}.`);
    }),
  );

  server.registerTool(
    "search_files",
    {
      description: "Tìm biểu thức chính quy trong nội dung file.",
      inputSchema: { pattern: z.string(), path: z.string().default("."), glob: z.string().default("") },
    },
    run(async ({ pattern, path: input, glob }) => {
      const regex = new RegExp(pattern, "i");
      const out = [];
      await walk(await resolve(input), 8, out);
      const hits = [];
      for (const entry of out) {
        if (entry.dir || (glob && !entry.path.endsWith(glob)) || hits.length >= 200) continue;
        const body = await fs.readFile(path.resolve(ROOT, entry.path), "utf8").catch(() => null);
        body?.split("\n").forEach((line, i) => {
          if (hits.length < 200 && regex.test(line))
            hits.push(`${entry.path}:${i + 1}: ${line.trim().slice(0, 200)}`);
        });
      }
      return text(hits.join("\n") || "Không tìm thấy.");
    }),
  );

  server.registerTool(
    "run_command",
    {
      description: `Chạy lệnh shell, thư mục làm việc bên trong ${ROOT}. Không dùng cho lệnh cần nhập liệu.`,
      inputSchema: { command: z.string(), cwd: z.string().default(".") },
    },
    run(async ({ command, cwd }) => {
      const dir = await resolve(cwd);
      const result = await new Promise((done) =>
        exec(command, { cwd: dir, timeout: TIMEOUT, maxBuffer: MAX * 2, windowsHide: true }, (error, out, err) =>
          done({ code: error?.code ?? 0, killed: Boolean(error?.killed), out, err }),
        ),
      );
      return text(
        [
          `Thư mục: ${rel(dir)} · Mã thoát: ${result.code}${result.killed ? ` · dừng do quá ${TIMEOUT} ms` : ""}`,
          result.out?.trim() && `--- stdout ---\n${result.out.slice(0, MAX)}`,
          result.err?.trim() && `--- stderr ---\n${result.err.slice(0, MAX)}`,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }),
  );

  return server;
}

if (process.argv.includes("--http")) {
  const sessions = new Map();
  http
    .createServer(async (req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end('{"ok":true}');
      }
      if (url.pathname !== "/mcp") {
        res.writeHead(404, { "Content-Type": "application/json" });
        return res.end('{"error":"Không tìm thấy."}');
      }

      // Khi người dùng mở trực tiếp qua trình duyệt web thông thường
      if (req.method === "GET" && String(req.headers.accept || "").includes("text/html")) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(
          JSON.stringify(
            {
              status: "online",
              name: NAME,
              mode: "mcp-server",
              message: "MCP Server đang hoạt động tốt và sẵn sàng nhận kết nối từ ChatGPT!",
            },
            null,
            2,
          ),
        );
      }

      let transport = sessions.get(req.headers["mcp-session-id"]);
      if (!transport) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => sessions.set(id, transport),
          onsessionclosed: (id) => sessions.delete(id),
        });
        await build().connect(transport);
      }
      let body;
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
      }
      await transport.handleRequest(req, res, body);
    })
    .listen(PORT, "127.0.0.1", () => {
      console.error(`${NAME} · http://127.0.0.1:${PORT}/mcp`);
      console.error(`Thư mục gốc: ${ROOT}`);
    });
} else {
  await build().connect(new StdioServerTransport());
  console.error(`${NAME} · stdio · thư mục gốc: ${ROOT}`);
}
