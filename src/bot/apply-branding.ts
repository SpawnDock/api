// src/bot/apply-branding.ts
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { readBotConfig } from "./config.js";
import {
  setMyName,
  setMyDescription,
  setMyShortDescription,
  setMyProfilePhoto,
  setMyCommands,
} from "./telegram.js";

function readText(filePath: string): string {
  return readFileSync(filePath, "utf-8").trim();
}

async function main(): Promise<void> {
  const resourceDir = resolve(process.argv[2] || process.env.BOT_RESOURCE_DIR || "bot-resource");

  if (!existsSync(resourceDir)) {
    console.error(`Resource directory not found: ${resourceDir}`);
    process.exit(1);
  }

  console.log(`Applying branding from: ${resourceDir}`);

  const cfg = readBotConfig();
  const token = cfg.telegramBotToken;

  const steps: Array<{ label: string; run: () => Promise<void> }> = [];

  const nameFile = resolve(resourceDir, "name.md");
  if (existsSync(nameFile)) {
    const name = readText(nameFile);
    steps.push({ label: `setMyName → "${name}"`, run: () => setMyName(token, name) });
  }

  const descFile = resolve(resourceDir, "description.md");
  if (existsSync(descFile)) {
    const desc = readText(descFile);
    steps.push({ label: `setMyDescription → "${desc}"`, run: () => setMyDescription(token, desc) });
  }

  const shortDescFile = resolve(resourceDir, "helo-description.md");
  if (existsSync(shortDescFile)) {
    const shortDesc = readText(shortDescFile);
    steps.push({ label: `setMyShortDescription → "${shortDesc.slice(0, 40)}..."`, run: () => setMyShortDescription(token, shortDesc) });
  }

  const photoFile = resolve(resourceDir, "spawndock-logo.png");
  if (existsSync(photoFile)) {
    steps.push({ label: `setMyProfilePhoto → spawndock-logo.png`, run: () => setMyProfilePhoto(token, photoFile) });
  }

  steps.push({ label: "setMyCommands", run: () => setMyCommands(token) });

  for (const step of steps) {
    process.stdout.write(`  ${step.label} ... `);
    try {
      await step.run();
      console.log("OK");
    } catch (err: any) {
      console.log(`FAIL: ${err.message}`);
    }
  }

  console.log("Branding applied.");
}

main().catch((err) => {
  console.error(`Fatal: ${err.message}`);
  process.exit(1);
});
