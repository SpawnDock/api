// src/index.ts
import { createApp } from "./server.js";
import { config } from "./config.js";

const app = createApp();

app.listen(config.port, () => {
  console.log(`MCP TMA Knowledge Server listening on port ${config.port}`);
});
