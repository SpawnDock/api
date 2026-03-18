// src/supabase/users.ts
import { getSupabaseClient } from "./client.js";
import type { TierName } from "../license/tiers.js";

export interface UserRecord {
  id: number;
  tier: TierName;
  tma_created: number;
  tma_limit: number;
  expires_at: string | null;
}

export async function getUser(userId: number): Promise<UserRecord | null> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.from("users").select("*").eq("id", userId).single();
  if (error) return null;
  return data as UserRecord;
}

export async function incrementTmaCount(userId: number): Promise<void> {
  const sb = getSupabaseClient();
  await sb.rpc("increment_tma_count", { user_id: userId });
}
