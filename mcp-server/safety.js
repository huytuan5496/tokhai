import fs from "node:fs/promises";
import path from "node:path";

export const config = {
  root: path.resolve(process.env.MCP_ROOT || process.cwd()),
  token: process.env.MCP_TOKEN || "",
  port: Number(process.env.MCP_PORT || 8848),
  // off = khong cho chay lenh, allowlist = chi lenh trong danh sach, full = moi lenh
  shell: (process.env.MCP_SHELL || "allowlist").toLowerCase(),
  allowed: (process.env.MCP_ALLOWED_COMMANDS ||
    "git,node,npm,npx,python,pip,dir,ls,cat,type,findstr,grep,where,echo,curl")
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean),
  commandTimeoutMs: Number(process.env.MCP_COMMAND_TIMEOUT_MS || 60000),
  maxOutputBytes: Number(process.env.MCP_MAX_OUTPUT_BYTES || 200000),
  maxFileBytes: Number(process.env.MCP_MAX_FILE_BYTES || 2000000),
  // Chan ngay ca khi nam trong thu muc goc. Dat MCP_DENY="" de bo hoan toan.
  deny: (process.env.MCP_DENY ??
    ".env,.git,data,output,node_modules,tools/gpt-web-gateway")
    .split(",")
    .map((entry) => entry.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""))
    .filter(Boolean),
};

export class ToolError extends Error {}

// Chan thoat khoi thu muc goc. Phai giai symlink that su, vi mot link tro ra
// ngoai se vuot qua phep so sanh chuoi don thuan.
export async function safePath(input, { mustExist = false } = {}) {
  const target = path.resolve(config.root, String(input ?? "."));
  const inside = (candidate) => {
    const rel = path.relative(config.root, candidate);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  };
  if (!inside(target))
    throw new ToolError(
      `Đường dẫn nằm ngoài thư mục cho phép (${config.root}).`,
    );
  let real;
  try {
    real = await fs.realpath(target);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (mustExist) throw new ToolError(`Không tìm thấy: ${input}`);
    // File chua ton tai: kiem tra thu muc cha da giai symlink.
    const parent = await fs.realpath(path.dirname(target)).catch(() => null);
    if (parent && !inside(parent))
      throw new ToolError("Thư mục cha nằm ngoài thư mục cho phép.");
    return target;
  }
  if (!inside(real))
    throw new ToolError("Đường dẫn trỏ ra ngoài thư mục cho phép qua symlink.");
  checkDenied(real);
  return real;
}

// Khoa API trong .env va chung tu that trong data/ khong duoc ra khoi may,
// ke ca khi thu muc goc bao trum chung.
export function isDenied(target) {
  const rel = path.relative(config.root, target).replace(/\\/g, "/");
  if (!rel || rel.startsWith("..")) return false;
  return config.deny.some((entry) => rel === entry || rel.startsWith(entry + "/"));
}

function checkDenied(target) {
  const rel = path.relative(config.root, target).replace(/\\/g, "/");
  if (!rel || rel.startsWith("..")) return;
  for (const entry of config.deny)
    if (rel === entry || rel.startsWith(entry + "/"))
      throw new ToolError(
        `"${rel}" nằm trong danh sách chặn (MCP_DENY=${config.deny.join(",")}). ` +
          "Chứa khóa API hoặc dữ liệu nhạy cảm nên không expose qua MCP.",
      );
}

export function checkCommand(command) {
  if (config.shell === "off")
    throw new ToolError(
      "Chạy lệnh đang tắt. Đặt MCP_SHELL=allowlist hoặc full để bật.",
    );
  if (config.shell === "full") return;
  const first = String(command).trim().split(/\s+/)[0] || "";
  const name = path.basename(first.replace(/^["']|["']$/g, "")).toLowerCase()
    .replace(/\.(exe|cmd|bat)$/, "");
  if (!config.allowed.includes(name))
    throw new ToolError(
      `Lệnh "${name}" không có trong danh sách cho phép: ${config.allowed.join(", ")}. ` +
        "Thêm vào MCP_ALLOWED_COMMANDS hoặc đặt MCP_SHELL=full.",
    );
}

export function clip(text) {
  const value = String(text ?? "");
  return value.length > config.maxOutputBytes
    ? value.slice(0, config.maxOutputBytes) +
        `\n... (đã cắt, vượt ${config.maxOutputBytes} ký tự)`
    : value;
}

export const relative = (target) => path.relative(config.root, target) || ".";
