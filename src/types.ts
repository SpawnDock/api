// src/types.ts
export type BotLocale = "en" | "ru";

export type ProjectStatus = "draft" | "active";
export type TunnelStatus = "connected" | "disconnected";

export interface Project {
  id: string;
  slug: string;
  title: string;
  templateId: string;
  ownerTelegramId: number | null;
  createdAt: string;
  status: ProjectStatus;
}

export interface PairingToken {
  token: string;
  projectId: string;
  createdAt: string;
  expiresAt: string | null;
  claimedAt: string | null;
  claimedDeviceId: string | null;
}

export interface DeviceCredential {
  id: string;
  projectId: string;
  label: string;
  secret: string;
  mcpApiKey: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface TunnelSession {
  id: string;
  projectId: string;
  deviceId: string;
  localOrigin: string;
  connectedAt: string;
  lastHeartbeatAt: string;
  status: TunnelStatus;
}

export interface StoreState {
  projects: Project[];
  pairingTokens: PairingToken[];
  deviceCredentials: DeviceCredential[];
  tunnelSessions: TunnelSession[];
  /** Telegram user id (string) → preferred bot locale */
  userLocales: Record<string, BotLocale>;
}

export interface Runtime {
  state: StoreState;
  connectionsBySlug: Map<string, ActiveTunnelConnection>;
  pendingResponses: Map<string, PendingResponse>;
}

export interface ActiveTunnelConnection {
  sessionId: string;
  projectSlug: string;
  deviceId: string;
  ws: import("ws").WebSocket;
}

export interface PendingResponse {
  response: import("express").Response;
  slug: string;
  timeoutId: NodeJS.Timeout;
}

// Tunnel protocol messages
export interface SerializedHttpRequest {
  requestId: string;
  method: string;
  path: string;
  headers: [string, string][];
  body?: { encoding: "utf8" | "base64"; value: string };
}

export interface SerializedHttpResponse {
  requestId: string;
  status: number;
  headers: [string, string][];
  body?: { encoding: "utf8" | "base64"; value: string };
}

export type TunnelClientMessage =
  | { type: "hello"; projectSlug: string; port: number; protocolVersion: 1 }
  | { type: "heartbeat"; projectSlug: string; timestamp: number }
  | { type: "http-response"; response: SerializedHttpResponse }
  | { type: "pong"; nonce: string }
  | { type: "error"; requestId?: string; message: string };
