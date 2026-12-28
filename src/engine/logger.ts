export type LogLevel = "debug" | "info" | "warn" | "error";

export interface EngineLogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

/**
 * Structured logger for the TesselForge local CAD engine.
 * Writes to stderr so MCP stdio JSON-RPC framing on stdout stays clean.
 */
export function logEngine(
  level: LogLevel,
  scope: string,
  message: string,
  meta?: Record<string, unknown>,
): EngineLogEntry {
  const entry: EngineLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta ? { meta } : {}),
  };
  const suffix = meta ? ` ${JSON.stringify(meta)}` : "";
  process.stderr.write(`[TesselForge] [${level.toUpperCase()}] [${scope}] ${message}${suffix}\n`);
  return entry;
}
