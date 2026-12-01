import { createServer } from "node:http";
import { loadConfig } from "./config.mjs";
import { createEventStore } from "./store-factory.mjs";
import { createApp } from "./app.mjs";

const config = loadConfig();
const store = createEventStore(config);
const app = createApp({ config, store });

const server = createServer(async (req, res) => {
  const origin = `http://${req.headers.host || "localhost"}`;
  const url = new URL(req.url || "/", origin);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;

  const request = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: ["GET", "HEAD"].includes(req.method || "GET") ? undefined : body
  });

  const result = await app(request);
  res.statusCode = result.status;
  result.headers.forEach((value, key) => res.setHeader(key, value));
  const output = Buffer.from(await result.arrayBuffer());
  res.end(output);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down Easy Connect adapter.`);
  server.close(async () => {
    try { await store.close?.(); }
    finally { process.exit(0); }
  });
}
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

server.listen(config.port, () => {
  console.log(`Easy Connect adapter listening on http://localhost:${config.port}${config.basePath}`);
});
