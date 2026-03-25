export type UsageService = "search" | "mcp" | "bot" | "tunnel" | "landing";

export type UsageActorType =
  | "api_token"
  | "telegram_user"
  | "anonymous_ip"
  | "tunnel_client"
  | "internal"
  | "unknown";
