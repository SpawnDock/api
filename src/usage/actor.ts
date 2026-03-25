import { createHash } from "node:crypto";

export function hashActorValue(value: string): string {
  const salt = (process.env.USAGE_ACTOR_SALT || "usage-actor-salt-change-in-prod").trim();
  return createHash("sha256").update(salt).update("|").update(value).digest("hex").slice(0, 24);
}
