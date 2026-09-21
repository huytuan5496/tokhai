import { exec } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { checkCommand, clip, config, isDenied, relative, safePath, ToolError } from "./safety.js";

const text = (value) => ({ content: [{ type: "text", text: String(value) }] });
const failed = (message) => ({
  content: [{ type: "text", text: String(message) }],
  isError: true,
});

const guard = (handler) => async (args) => {
  try {
    return await handler(args);
  } catch (error) {
    if (error instanceof ToolError) return failed(error.message);
    return failed(`Lỗi: ${error.message}`);
  }
};

async function walk(dir, depth, results, limit) {
  if (depth < 0 || results.length >= limit) return;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (results.length >= limit) return;
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (isDenied(full)) continue;
    results.push({ path: relative(full), directory: entry.isDirectory() });
    if (entry.isDirectory()) await walk(full, depth - 1, results, limit);
  }
}

export function registerTools(server) {
  server.registerTool(
    "list_directory",
    {
      title: "Liệt kê thư mục",
      description:
        "Liệt kê file và thư mục con bên trong thư mục gốc được phép. " +
        "Bỏ qua node_modules và .git. Đường dẫn tương đối so với thư mục gốc.",
      inputSchema: {
        path: z.string().default(".").describe("Đường dẫn tương đối, mặc định là thư mục gốc"),
        depth: z.number().int().min(0).max(5).default(1).describe("Độ sâu duyệt, 0 là chỉ thư mục hiện tại"),
      },
    },
    guard(async ({ path: input, depth }) => {
      const dir = await safePath(input, { mustExist: true });
      const stat = await fs.stat(dir);
      if (!stat.isDirectory()) throw new ToolError(`${input} không phải thư mục.`);
      const results = [];
      await walk(dir, depth, results, 2000);
      if (!results.length) return text("(thư mục rỗng)");
      return text(
        results
          .map((entry) => `${entry.directory ? "[DIR] " : "      "}${entry.path}`)
          .join("\n"),
      );
    }),
  );

  server.registerTool(
    "read_file",
    {
      title: "Đọc file",
      description: "Đọc nội dung một file văn bản trong thư mục gốc được phép.",
      inputSchema: {
        path: z.string().describe("Đường dẫn tương đối tới file"),
        offset: z.number().int().min(0).default(0).describe("Bỏ qua bao nhiêu dòng đầu"),
        limit: z.number().int().min(1).max(5000).default(2000).describe("Đọc tối đa bao nhiêu dòng"),
      },
    },
    guard(async ({ path: input, offset, limit }) => {
      const file = await safePath(input, { mustExist: true });
      const stat = await fs.stat(file);
      if (stat.isDirectory()) throw new ToolError(`${input} là thư mục, không phải file.`);
      if (stat.size > config.maxFileBytes)
        throw new ToolError(
          `File ${stat.size} byte, vượt giới hạn ${config.maxFileBytes} byte.`,
        );
      const lines = (await fs.readFile(file, "utf8")).split("\n");
      const slice = lines.slice(offset, offset + limit);
      const note =
        lines.length > offset + limit
          ? `\n... (còn ${lines.length - offset - limit} dòng nữa)`
          : "";
      return text(clip(slice.join("\n")) + note);
    }),
  );

  server.registerTool(
    "write_file",
    {
      title: "Ghi file",
      description:
        "Ghi đè hoặc tạo mới một file văn bản trong thư mục gốc được phép. " +
        "Tự tạo thư mục cha nếu chưa có.",
      inputSchema: {
        path: z.string().describe("Đường dẫn tương đối tới file"),
        content: z.string().describe("Nội dung ghi vào file"),
      },
    },
    guard(async ({ path: input, content }) => {
      const file = await safePath(input);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, content, "utf8");
      return text(`Đã ghi ${Buffer.byteLength(content, "utf8")} byte vào ${relative(file)}.`);
    }),
  );

  server.registerTool(
    "search_files",
    {
      title: "Tìm trong file",
      description:
        "Tìm chuỗi hoặc biểu thức chính quy trong nội dung các file dưới thư mục gốc.",
      inputSchema: {
        pattern: z.string().describe("Biểu thức chính quy cần tìm"),
        path: z.string().default(".").describe("Thư mục bắt đầu tìm"),
        glob: z.string().default("").describe("Lọc theo đuôi file, ví dụ .js hoặc .md"),
        maxResults: z.number().int().min(1).max(500).default(100),
      },
    },
    guard(async ({ pattern, path: input, glob, maxResults }) => {
      const dir = await safePath(input, { mustExist: true });
      let regex;
      try {
        regex = new RegExp(pattern, "i");
      } catch (error) {
        throw new ToolError(`Biểu thức chính quy sai: ${error.message}`);
      }
      const files = [];
      await walk(dir, 6, files, 8000);
      const hits = [];
      for (const entry of files) {
        if (entry.directory) continue;
        if (glob && !entry.path.endsWith(glob)) continue;
        if (hits.length >= maxResults) break;
        const full = path.resolve(config.root, entry.path);
        const stat = await fs.stat(full).catch(() => null);
        if (!stat || stat.size > config.maxFileBytes) continue;
        const content = await fs.readFile(full, "utf8").catch(() => null);
        if (content === null) continue;
        content.split("\n").forEach((line, index) => {
          if (hits.length < maxResults && regex.test(line))
            hits.push(`${entry.path}:${index + 1}: ${line.trim().slice(0, 200)}`);
        });
      }
      return text(hits.length ? clip(hits.join("\n")) : "Không tìm thấy kết quả nào.");
    }),
  );

  server.registerTool(
    "run_command",
    {
      title: "Chạy lệnh",
      description:
        `Chạy một lệnh shell với thư mục làm việc bên trong thư mục gốc. ` +
        `Chế độ hiện tại: ${config.shell}. Lệnh bị giới hạn ${config.commandTimeoutMs} ms. ` +
        "Không dùng cho lệnh cần nhập liệu tương tác.",
      inputSchema: {
        command: z.string().describe("Lệnh đầy đủ cần chạy"),
        cwd: z.string().default(".").describe("Thư mục làm việc, tương đối so với thư mục gốc"),
      },
    },
    guard(async ({ command, cwd }) => {
      checkCommand(command);
      const dir = await safePath(cwd, { mustExist: true });
      const result = await new Promise((resolve) => {
        exec(
          command,
          {
            cwd: dir,
            timeout: config.commandTimeoutMs,
            maxBuffer: config.maxOutputBytes * 2,
            windowsHide: true,
          },
          (error, stdout, stderr) =>
            resolve({
              code: error?.code ?? 0,
              killed: Boolean(error?.killed),
              stdout,
              stderr,
            }),
        );
      });
      const parts = [`Thư mục: ${relative(dir)}`, `Mã thoát: ${result.code}`];
      if (result.killed) parts.push(`Bị dừng do quá ${config.commandTimeoutMs} ms.`);
      if (result.stdout?.trim()) parts.push(`--- stdout ---\n${clip(result.stdout)}`);
      if (result.stderr?.trim()) parts.push(`--- stderr ---\n${clip(result.stderr)}`);
      return text(parts.join("\n"));
    }),
  );
}
