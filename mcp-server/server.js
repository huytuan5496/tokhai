#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import http from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "./safety.js";
import { registerTools } from "./tools.js";

const buildServer = () => {
  const server = new McpServer({ name: "tokhai-mcp", version: "1.0.0" });
  registerTools(server);
  return server;
};

async function runStdio() {
  const server = buildServer();
  await server.connect(new StdioServerTransport());
  // stdout danh cho giao thuc, moi thu khac phai ra stderr.
  console.error(`MCP stdio sẵn sàng. Thư mục gốc: ${config.root}`);
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 4_000_000) reject(new Error("Body quá lớn."));
    });
    req.on("end", () => {
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Body không phải JSON hợp lệ."));
      }
    });
    req.on("error", reject);
  });

const send = (res, status, payload) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
};

async function runHttp() {
  if (!config.token) {
    console.error(
      "Thiếu MCP_TOKEN. Chế độ HTTP sẽ mở ra internet qua tunnel nên bắt buộc phải có token.",
    );
    process.exit(1);
  }
  const sessions = new Map();

  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
    if (url.pathname === "/health") return send(res, 200, { ok: true });
    if (url.pathname !== "/mcp") return send(res, 404, { error: "Không tìm thấy." });

    // Token la ranh gioi bao mat that su cua endpoint nay.
    const header = String(req.headers.authorization || "");
    const bearer = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (bearer !== config.token && url.searchParams.get("token") !== config.token)
      return send(res, 401, { error: "Sai hoặc thiếu token." });

    try {
      const sessionId = req.headers["mcp-session-id"];
      let transport = sessionId ? sessions.get(sessionId) : undefined;
      if (!transport) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => sessions.set(id, transport),
          onsessionclosed: (id) => sessions.delete(id),
          enableDnsRebindingProtection: false,
        });
        await buildServer().connect(transport);
      }
      const body = req.method === "POST" ? await readBody(req) : undefined;
      await transport.handleRequest(req, res, body);
    } catch (error) {
      console.error("Lỗi xử lý request:", error.message);
      if (!res.headersSent) send(res, 500, { error: error.message });
    }
  });

  httpServer.listen(config.port, "127.0.0.1", () => {
    console.error(`MCP HTTP: http://127.0.0.1:${config.port}/mcp`);
    console.error(`Thư mục gốc : ${config.root}`);
    console.error(`Chạy lệnh   : ${config.shell}`);
    console.error("Chỉ lắng nghe 127.0.0.1. Mở ra ngoài bằng tunnel riêng.");
  });
}

const http_mode = process.argv.includes("--http");
await (http_mode ? runHttp() : runStdio());
