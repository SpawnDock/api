// src/projects.ts
import { randomUUID } from "node:crypto";
import type {
  StoreState, Project, PairingToken, DeviceCredential,
  TunnelSession,
} from "./types.js";

export function makeId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "")}`;
}

export function normalizeSlug(input: string): string {
  const normalized = input.trim().toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  let start = 0, end = normalized.length;
  while (start < end && normalized[start] === "-") start++;
  while (end > start && normalized[end - 1] === "-") end--;
  const trimmed = normalized.slice(start, end);
  return trimmed.length > 0 ? trimmed : "project";
}

export function uniqueSlug(state: StoreState, base: string): string {
  if (!state.projects.some((p) => p.slug === base)) return base;
  let i = 2;
  while (state.projects.some((p) => p.slug === `${base}-${i}`)) i++;
  return `${base}-${i}`;
}

export function addMinutes(iso: string, minutes: number): string {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() + minutes);
  return d.toISOString();
}

export function buildLaunchUrl(publicOrigin: string, slug: string, previewPrefix = "/preview"): string {
  const origin = publicOrigin.replace(/\/$/, "");
  const prefix = previewPrefix.startsWith("/") ? previewPrefix : `/${previewPrefix}`;
  return `${origin}${prefix.replace(/\/$/, "")}/${slug}`;
}

export function resolveMiniAppProjectSlug(values: ReadonlyArray<string | null | undefined>): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
}

export function createProject(
  state: StoreState,
  input: { title: string; slug?: string; templateId?: string; ownerTelegramId?: number | null }
): { state: StoreState; project: Project; pairingToken: PairingToken } {
  const now = new Date().toISOString();
  const projectId = makeId("project");
  const slug = uniqueSlug(state, normalizeSlug(input.slug ?? input.title));

  const project: Project = {
    id: projectId,
    slug,
    title: input.title,
    templateId: input.templateId ?? "nextjs-template",
    ownerTelegramId: input.ownerTelegramId ?? null,
    createdAt: now,
    status: "draft",
  };

  const pairingToken: PairingToken = {
    token: makeId("pair"),
    projectId,
    createdAt: now,
    expiresAt: null,
    claimedAt: null,
    claimedDeviceId: null,
  };

  return {
    state: {
      ...state,
      projects: [project, ...state.projects],
      pairingTokens: [pairingToken, ...state.pairingTokens],
    },
    project,
    pairingToken,
  };
}

export type ClaimError = "TokenNotFound" | "TokenExpired" | "TokenAlreadyClaimed" | "ProjectNotFound";

export function inspectPairingToken(
  state: StoreState,
  token: string,
): { project: Project; pairingToken: PairingToken } | { error: ClaimError } {
  const tokenRecord = state.pairingTokens.find((t) => t.token === token) ?? null;
  if (!tokenRecord) return { error: "TokenNotFound" };

  const project = state.projects.find((p) => p.id === tokenRecord.projectId) ?? null;
  if (!project) return { error: "ProjectNotFound" };
  if (tokenRecord.claimedAt) return { error: "TokenAlreadyClaimed" };
  if (tokenRecord.expiresAt !== null && Date.parse(tokenRecord.expiresAt) <= Date.now()) {
    return { error: "TokenExpired" };
  }

  return {
    project,
    pairingToken: tokenRecord,
  };
}

export function claimPairingToken(
  state: StoreState,
  token: string,
  deviceLabel = "SpawnDock device"
): { state: StoreState; project: Project; deviceCredential: DeviceCredential; mcpApiKey: string } | { error: ClaimError } {
  const tokenRecord = state.pairingTokens.find((t) => t.token === token) ?? null;
  if (!tokenRecord) return { error: "TokenNotFound" };

  const project = state.projects.find((p) => p.id === tokenRecord.projectId) ?? null;
  if (!project) return { error: "ProjectNotFound" };

  if (tokenRecord.claimedAt) {
    const existingDevice = tokenRecord.claimedDeviceId === null
      ? null
      : state.deviceCredentials.find((credential) =>
        credential.id === tokenRecord.claimedDeviceId && credential.projectId === project.id
      ) ?? null;

    if (!existingDevice || existingDevice.revokedAt) {
      return { error: "TokenAlreadyClaimed" };
    }

    return {
      state,
      project,
      deviceCredential: existingDevice,
      mcpApiKey: existingDevice.mcpApiKey,
    };
  }

  if (tokenRecord.expiresAt !== null && Date.parse(tokenRecord.expiresAt) <= Date.now()) {
    return { error: "TokenExpired" };
  }

  const deviceId = makeId("device");
  const deviceSecret = makeId("secret");
  const mcpApiKey = makeId("mcp");
  const now = new Date().toISOString();

  const deviceCredential: DeviceCredential = {
    id: deviceId,
    projectId: project.id,
    label: deviceLabel,
    secret: deviceSecret,
    mcpApiKey,
    createdAt: now,
    revokedAt: null,
  };

  const updatedToken: PairingToken = { ...tokenRecord, claimedAt: now, claimedDeviceId: deviceId };

  return {
    state: {
      ...state,
      projects: state.projects.map((p) => p.id === project.id ? { ...p, status: "active" as const } : p),
      pairingTokens: state.pairingTokens.map((t) => t.token === token ? updatedToken : t),
      deviceCredentials: [deviceCredential, ...state.deviceCredentials],
    },
    project,
    deviceCredential,
    mcpApiKey,
  };
}

export type ConnectTunnelError = "ProjectNotFound" | "DeviceNotFound" | "DeviceRevoked" | "DeviceSecretMismatch";

export function connectTunnelSession(
  state: StoreState,
  input: { projectSlug: string; deviceId: string; deviceSecret: string; localOrigin: string }
): { state: StoreState; project: Project; session: TunnelSession } | { error: ConnectTunnelError } {
  const project = state.projects.find((p) => p.slug === input.projectSlug) ?? null;
  if (!project) return { error: "ProjectNotFound" };

  const device = state.deviceCredentials.find((d) => d.id === input.deviceId && d.projectId === project.id) ?? null;
  if (!device) return { error: "DeviceNotFound" };
  if (device.revokedAt) return { error: "DeviceRevoked" };
  if (device.secret !== input.deviceSecret) return { error: "DeviceSecretMismatch" };

  const now = new Date().toISOString();
  const session: TunnelSession = {
    id: makeId("session"),
    projectId: project.id,
    deviceId: device.id,
    localOrigin: input.localOrigin,
    connectedAt: now,
    lastHeartbeatAt: now,
    status: "connected",
  };

  return {
    state: {
      ...state,
      projects: state.projects.map((p) => p.id === project.id ? { ...p, status: "active" as const } : p),
      tunnelSessions: [
        ...state.tunnelSessions.map((s) =>
          s.projectId === project.id && s.status === "connected"
            ? { ...s, status: "disconnected" as const, lastHeartbeatAt: now }
            : s
        ),
        session,
      ],
    },
    project,
    session,
  };
}

export function disconnectTunnelSession(state: StoreState, sessionId: string): StoreState {
  const now = new Date().toISOString();
  return {
    ...state,
    tunnelSessions: state.tunnelSessions.map((s) =>
      s.id === sessionId ? { ...s, status: "disconnected" as const, lastHeartbeatAt: now } : s
    ),
  };
}

export function heartbeatTunnelSession(state: StoreState, sessionId: string): StoreState {
  const now = new Date().toISOString();
  return {
    ...state,
    tunnelSessions: state.tunnelSessions.map((s) =>
      s.id === sessionId ? { ...s, lastHeartbeatAt: now } : s
    ),
  };
}

export function findProjectBySlug(state: StoreState, slug: string): Project | null {
  return state.projects.find((p) => p.slug === slug) ?? null;
}

export function findConnectedSession(state: StoreState, slug: string): TunnelSession | null {
  const project = findProjectBySlug(state, slug);
  if (!project) return null;
  return state.tunnelSessions.find((s) => s.projectId === project.id && s.status === "connected") ?? null;
}

export function resolveProjectLaunchInfo(state: StoreState, slug: string, publicOrigin: string, previewPrefix = "/preview") {
  const project = findProjectBySlug(state, slug);
  const session = findConnectedSession(state, slug);
  return {
    slug,
    launchUrl: buildLaunchUrl(publicOrigin, slug, previewPrefix),
    status: session ? "connected" as const : "offline" as const,
    project,
    session,
  };
}

export function resolveOwnedProjectLaunchInfo(
  state: StoreState,
  slug: string,
  ownerTelegramId: number,
  publicOrigin: string,
  previewPrefix = "/preview",
) {
  const info = resolveProjectLaunchInfo(state, slug, publicOrigin, previewPrefix);
  if (!info.project || info.project.ownerTelegramId !== ownerTelegramId) {
    return {
      slug,
      launchUrl: buildLaunchUrl(publicOrigin, slug, previewPrefix),
      status: "offline" as const,
      project: null,
      session: null,
    };
  }

  return info;
}

export function parsePreviewRoute(pathname: string, previewPrefix = "/preview"): { slug: string; path: string } | null {
  const prefix = previewPrefix.startsWith("/") ? previewPrefix : `/${previewPrefix}`;
  if (!pathname.startsWith(`${prefix}/`)) return null;
  const remaining = pathname.slice(prefix.length + 1);
  const sepIdx = remaining.indexOf("/");
  const slug = sepIdx === -1 ? remaining : remaining.slice(0, sepIdx);
  const path = sepIdx === -1 ? "/" : remaining.slice(sepIdx) || "/";
  return slug.length > 0 ? { slug, path } : null;
}
