import { env } from "cloudflare:workers";

interface SimpleKvNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

type AppEnvRecord = Record<string, unknown> & {
  APP_KV?: SimpleKvNamespace;
};

export function getAppKv(): SimpleKvNamespace | null {
  try {
    const cfEnv = env as unknown as AppEnvRecord | undefined;
    if (cfEnv?.APP_KV && typeof cfEnv.APP_KV.get === "function") {
      return cfEnv.APP_KV;
    }
  } catch {
    // Fallback si se ejecuta fuera de workerd
  }
  return null;
}

export function getServerSecret(name: string): string | undefined {
  try {
    const cfEnv = env as unknown as AppEnvRecord | undefined;
    const fromCf = cfEnv?.[name];
    if (typeof fromCf === "string" && fromCf.trim()) {
      return fromCf.trim();
    }
  } catch {
    // Fallback a process.env
  }
  const fromProc = process.env[name];
  return typeof fromProc === "string" && fromProc.trim()
    ? fromProc.trim()
    : undefined;
}
