// src/license/checker.ts
import { getUser } from "../supabase/users.js";
import { canUseTemplate, canUseTonFeature, canUseAgent, type TierName } from "./tiers.js";

export interface License {
  tier: TierName;
  remaining_tma: number;
  allows(type: "template", value: string): boolean;
  allows(type: "ton_feature", value: string): boolean;
  allows(type: "agent", value: string): boolean;
  allows(type: string, value: string): boolean;
}

export async function checkLicense(userId: number): Promise<License> {
  const user = await getUser(userId);
  if (!user) {
    return createLicense("free", 1);
  }
  const remaining = user.tma_limit - user.tma_created;
  return createLicense(user.tier, remaining);
}

function createLicense(tier: TierName, remaining: number): License {
  return {
    tier,
    remaining_tma: remaining,
    allows(type: string, value: string): boolean {
      switch (type) {
        case "template": return canUseTemplate(tier, value as any);
        case "ton_feature": return canUseTonFeature(tier, value as any);
        case "agent": return canUseAgent(tier, value as any);
        default: return false;
      }
    },
  };
}
