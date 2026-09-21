import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const client = new Client({ name: "test-http", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(
  new URL("http://127.0.0.1:8848/mcp"),
  { requestInit: { headers: { Authorization: "Bearer test-token-123" } } },
));
const { tools } = await client.listTools();
console.log("KET NOI OK. Tools:", tools.map((t) => t.name).join(", "));
const r = await client.callTool({ name: "run_command", arguments: { command: "node --version" } });
console.log("run_command ->", r.content[0].text.replace(/\n/g, " | "));
const f = await client.callTool({ name: "read_file", arguments: { path: "demo.txt" } });
console.log("read_file   ->", JSON.stringify(f.content[0].text));
await client.close();
