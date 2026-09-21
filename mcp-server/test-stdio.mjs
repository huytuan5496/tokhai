import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const client = new Client({ name: "test", version: "1.0.0" });
await client.connect(new StdioClientTransport({
  command: process.execPath, args: ["server.js"],
  env: { ...process.env, MCP_ROOT: "./sandbox", MCP_SHELL: "allowlist" },
}));
const { tools } = await client.listTools();
console.log("TOOLS:", tools.map((t) => t.name).join(", "));
const call = async (name, args) => {
  const r = await client.callTool({ name, arguments: args });
  console.log(`\n--- ${name} ${JSON.stringify(args)} ---`);
  console.log(r.isError ? "[LOI] " + r.content[0].text : r.content[0].text);
};
await call("list_directory", { path: "." });
await call("read_file", { path: "demo.txt" });
await call("write_file", { path: "sub/new.txt", content: "noi dung moi" });
await call("search_files", { pattern: "dong" });
await call("run_command", { command: "node --version" });
await call("run_command", { command: "shutdown /s" });
await call("read_file", { path: "../../.env" });
await call("write_file", { path: "../escape.txt", content: "x" });
await client.close();
