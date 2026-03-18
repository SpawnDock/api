export function createLogger(context: string) {
  return {
    info: (msg: string, data?: Record<string, unknown>) =>
      console.error(JSON.stringify({ level: "info", context, msg, ...data, ts: new Date().toISOString() })),
    error: (msg: string, data?: Record<string, unknown>) =>
      console.error(JSON.stringify({ level: "error", context, msg, ...data, ts: new Date().toISOString() })),
    warn: (msg: string, data?: Record<string, unknown>) =>
      console.error(JSON.stringify({ level: "warn", context, msg, ...data, ts: new Date().toISOString() })),
  };
}
