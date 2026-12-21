import { getAppKv } from "./cf-env";
import {
  createEmptyClientProfile,
  type ClientProfile,
} from "./client-profile";

const KV_CLIENTS_KEY = "iproppi:clients:v1";
const MAX_CLIENTS = 250;

export interface ClientsStore {
  clients: ClientProfile[];
  updatedAt: string;
}

// Respaldo en memoria por si APP_KV no está disponible localmente
let memoryClients: ClientsStore = {
  clients: [],
  updatedAt: new Date().toISOString(),
};

export async function readClientsStore(): Promise<ClientsStore> {
  const kv = getAppKv();
  if (kv) {
    try {
      const raw = await kv.get(KV_CLIENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ClientsStore;
        if (parsed && Array.isArray(parsed.clients)) {
          memoryClients = parsed;
          return parsed;
        }
      }
    } catch {
      // Fallback a memoria
    }
  }
  return memoryClients;
}

export async function writeClientsStore(store: ClientsStore): Promise<void> {
  store.updatedAt = new Date().toISOString();
  if (store.clients.length > MAX_CLIENTS) {
    store.clients = store.clients.slice(0, MAX_CLIENTS);
  }
  memoryClients = store;
  const kv = getAppKv();
  if (kv) {
    try {
      await kv.put(KV_CLIENTS_KEY, JSON.stringify(store));
    } catch {
      // Silencioso si KV falla temporalmente
    }
  }
}

export function normalizePhoneKey(phone?: string | null): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  // Comparar últimos 8 dígitos (evita diferencias entre +569XXXXXXXX, 569XXXXXXXX, 9XXXXXXXX)
  return digits.length >= 8 ? digits.slice(-8) : digits;
}

export function normalizeEmailKey(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

export function sanitizeClientProfile(
  incoming: Partial<ClientProfile>,
  existing?: ClientProfile | null
): ClientProfile {
  const base = createEmptyClientProfile();
  const now = new Date().toISOString();
  const id =
    incoming.id && String(incoming.id).trim()
      ? String(incoming.id).trim()
      : existing?.id || crypto.randomUUID();

  return {
    ...base,
    ...(existing || {}),
    ...incoming,
    id,
    fullName: String(incoming.fullName || existing?.fullName || "").trim(),
    createdAt: existing?.createdAt || incoming.createdAt || now,
    updatedAt: now,
    debts: Array.isArray(incoming.debts)
      ? incoming.debts
      : existing?.debts || [],
    preferredCommunes: Array.isArray(incoming.preferredCommunes)
      ? incoming.preferredCommunes
      : existing?.preferredCommunes || [],
    preferredTypologies: Array.isArray(incoming.preferredTypologies)
      ? incoming.preferredTypologies
      : existing?.preferredTypologies || [],
    environmentPriorities: Array.isArray(incoming.environmentPriorities)
      ? incoming.environmentPriorities
      : existing?.environmentPriorities || base.environmentPriorities,
    meetingLogs: Array.isArray(incoming.meetingLogs)
      ? incoming.meetingLogs
      : existing?.meetingLogs || [],
    ghlTags: Array.isArray(incoming.ghlTags)
      ? incoming.ghlTags
      : existing?.ghlTags || [],
  };
}

export async function listClientsSorted(): Promise<{
  clients: ClientProfile[];
  storage: "cloudflare_kv" | "memory";
}> {
  const store = await readClientsStore();
  const sorted = [...store.clients].sort((a, b) =>
    (b.updatedAt || "").localeCompare(a.updatedAt || "")
  );
  return {
    clients: sorted,
    storage: getAppKv() ? "cloudflare_kv" : "memory",
  };
}

export async function upsertClientById(
  incoming: Partial<ClientProfile>
): Promise<{
  profile: ClientProfile;
  clients: ClientProfile[];
  storage: "cloudflare_kv" | "memory";
}> {
  const store = await readClientsStore();
  const id = incoming.id ? String(incoming.id).trim() : "";
  const existingIdx = id ? store.clients.findIndex((c) => c.id === id) : -1;
  const existing = existingIdx >= 0 ? store.clients[existingIdx] : null;
  const savedProfile = sanitizeClientProfile(incoming, existing);

  if (existingIdx >= 0) {
    store.clients[existingIdx] = savedProfile;
  } else {
    store.clients.unshift(savedProfile);
  }

  await writeClientsStore(store);

  const sorted = [...store.clients].sort((a, b) =>
    (b.updatedAt || "").localeCompare(a.updatedAt || "")
  );

  return {
    profile: savedProfile,
    clients: sorted,
    storage: getAppKv() ? "cloudflare_kv" : "memory",
  };
}

export async function deleteClientById(id: string): Promise<ClientProfile[]> {
  const store = await readClientsStore();
  store.clients = store.clients.filter((c) => c.id !== id);
  await writeClientsStore(store);
  return [...store.clients].sort((a, b) =>
    (b.updatedAt || "").localeCompare(a.updatedAt || "")
  );
}
