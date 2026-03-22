// src/bot/apply-branding.ts
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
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

function readToken(): string {
  const token = (process.env.TG_BOT_KEY || process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    console.error("TG_BOT_KEY or TELEGRAM_BOT_TOKEN is required");
    process.exit(1);
  }
  return token;
}

async function main(): Promise<void> {
  const resourceDir = resolve(process.argv[2] || process.env.BOT_RESOURCE_DIR || "bot-resource");

  if (!existsSync(resourceDir)) {
    console.error(`Resource directory not found: ${resourceDir}`);
    process.exit(1);
  }

  console.log(`Applying branding from: ${resourceDir}`);

  const token = readToken();

  const steps: Array<{ label: string; run: () => Promise<void> }> = [];

  const nameFile = resolve(resourceDir, "name.md");
  if (existsSync(nameFile)) {
    const name = readText(nameFile);
    steps.push({ label: `setMyName → "${name}"`, run: () => setMyName(token, name) });
  }

  // description.md → short description (profile "About", up to 120 chars)
  const shortDescFile = resolve(resourceDir, "description.md");
  if (existsSync(shortDescFile)) {
    const shortDesc = readText(shortDescFile);
    steps.push({ label: `setMyShortDescription → "${shortDesc}"`, run: () => setMyShortDescription(token, shortDesc) });
  }

  // helo-description.md → description (start screen text, up to 512 chars)
  const descFile = resolve(resourceDir, "helo-description.md");
  if (existsSync(descFile)) {
    const desc = readText(descFile);
    steps.push({ label: `setMyDescription → "${desc.slice(0, 40)}..."`, run: () => setMyDescription(token, desc) });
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
