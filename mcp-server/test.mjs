import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const c = new Client({ name: "test", version: "1.0.0" });
await c.connect(new StdioClientTransport({
  command: process.execPath, args: ["server.js"],
  env: { ...process.env, MCP_ROOT: "./sandbox" },
}));
console.log("TOOLS:", (await c.listTools()).tools.map((t) => t.name).join(", "));
const call = async (n, a) => {
  const r = await c.callTool({ name: n, arguments: a });
  console.log(`${n.padEnd(15)} ${r.isError ? "CHAN " : "OK   "} ${r.content[0].text.replace(/\s+/g, " ").slice(0, 90)}`);
};
await call("list_directory", { path: "." });
await call("read_file", { path: "demo.txt" });
await call("write_file", { path: "sub/a.txt", content: "xin chao" });
await call("search_files", { pattern: "dong" });
await call("run_command", { command: "node --version" });
await call("read_file", { path: "../../.env" });
await call("write_file", { path: "../escape.txt", content: "x" });
await call("run_command", { command: "dir", cwd: "C:/Users" });
await c.close();
