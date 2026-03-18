// src/license/tiers.ts
export type TierName = "free" | "pro" | "business";
export type TemplateType = "shop" | "game" | "landing" | "quiz" | "menu" | "portfolio";
export type TonFeature = "wallet" | "payments" | "nft" | "jettons";
export type AgentType = "claude" | "codex" | "gemini" | "auto";

interface TierConfig {
  templates: TemplateType[];
  tonFeatures: TonFeature[];
  agents: AgentType[];
  tmaLimit: number;
  customDomain: boolean;
  priority: "low" | "medium" | "high";
}

export const TIERS: Record<TierName, TierConfig> = {
  free: {
    templates: ["landing", "portfolio"],
    tonFeatures: [],
    agents: ["codex"],
    tmaLimit: 1,
    customDomain: false,
    priority: "low",
  },
  pro: {
    templates: ["landing", "portfolio", "shop", "menu", "quiz"],
    tonFeatures: ["wallet", "payments"],
    agents: ["claude", "codex", "auto"],
    tmaLimit: 10,
    customDomain: false,
    priority: "medium",
  },
  business: {
    templates: ["landing", "portfolio", "shop", "menu", "quiz", "game"],
    tonFeatures: ["wallet", "payments", "nft", "jettons"],
    agents: ["claude", "codex", "gemini", "auto"],
    tmaLimit: Infinity,
    customDomain: true,
    priority: "high",
  },
};

export function getTier(name: TierName): TierConfig {
  return TIERS[name];
}

export function canUseTemplate(tier: TierName, template: TemplateType): boolean {
  return TIERS[tier].templates.includes(template);
}

export function canUseTonFeature(tier: TierName, feature: TonFeature): boolean {
  return TIERS[tier].tonFeatures.includes(feature);
}

export function canUseAgent(tier: TierName, agent: AgentType): boolean {
  if (agent === "auto") return TIERS[tier].agents.includes("auto");
  return TIERS[tier].agents.includes(agent);
}
