// src/supabase/bot-tokens.ts
import { getSupabaseClient } from "./client.js";

export interface BotTokenRecord {
  ref: string;
  user_id: number;
  encrypted_token: string;
}

export async function storeBotToken(ref: string, userId: number, encryptedToken: string): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb.from("bot_tokens").upsert({
    ref,
    user_id: userId,
    encrypted_token: encryptedToken,
  });
  if (error) throw new Error(`Failed to store bot token: ${error.message}`);
}

export async function getBotToken(ref: string): Promise<string | null> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.from("bot_tokens").select("encrypted_token").eq("ref", ref).single();
  if (error || !data) return null;
  return data.encrypted_token;
}
