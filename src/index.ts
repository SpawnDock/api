// src/index.ts
import { createApp } from "./server.js";
import { config } from "./config.js";
import { loadState } from "./store.js";
import { attachTunnelServer } from "./tunnel.js";
import type { Runtime } from "./types.js";

const runtime: Runtime = {
  state: loadState(config.stateFile),
  connectionsBySlug: new Map(),
  pendingResponses: new Map(),
};

const app = createApp(runtime);
const server = app.listen(config.port, () => {
  console.log(`MCP server running on port ${config.port}`);
});

attachTunnelServer(server, runtime, config.stateFile);
