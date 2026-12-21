import { NextResponse } from "next/server";
import { getAppKv } from "@/lib/cf-env";
import type { ClientProfile } from "@/lib/client-profile";

const KV_CLIENTS_KEY = "iproppi:clients:v1";

interface ClientsStore {
  clients: ClientProfile[];
  updatedAt: string;
}

// Respaldo en memoria por si APP_KV no está disponible localmente
let memoryClients: ClientsStore = {
  clients: [],
  updatedAt: new Date().toISOString(),
};

async function readClientsStore(): Promise<ClientsStore> {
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

async function writeClientsStore(store: ClientsStore): Promise<void> {
  store.updatedAt = new Date().toISOString();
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

export async function GET() {
  try {
    const store = await readClientsStore();
    const sorted = [...store.clients].sort((a, b) =>
      (b.updatedAt || "").localeCompare(a.updatedAt || "")
    );
    return NextResponse.json({
      clients: sorted,
      count: sorted.length,
      storage: getAppKv() ? "cloudflare_kv" : "memory",
    });
  } catch (error) {
    console.error("Error leyendo fichas de clientes:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar las fichas de clientes." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { profile?: Partial<ClientProfile> };
    const incoming = body?.profile;

    if (!incoming || typeof incoming !== "object") {
      return NextResponse.json(
        { error: "Datos de ficha inválidos." },
        { status: 400 }
      );
    }

    const fullName = String(incoming.fullName || "").trim();
    if (!fullName) {
      return NextResponse.json(
        { error: "Ingresa al menos el nombre del cliente para guardar la ficha." },
        { status: 400 }
      );
    }

    const store = await readClientsStore();
    const now = new Date().toISOString();
    const id =
      incoming.id && String(incoming.id).trim()
        ? String(incoming.id).trim()
        : crypto.randomUUID();

    const existingIdx = store.clients.findIndex((c) => c.id === id);
    const savedProfile: ClientProfile = {
      ...(incoming as ClientProfile),
      id,
      fullName,
      createdAt:
        existingIdx >= 0
          ? store.clients[existingIdx].createdAt
          : incoming.createdAt || now,
      updatedAt: now,
      debts: Array.isArray(incoming.debts) ? incoming.debts : [],
      preferredCommunes: Array.isArray(incoming.preferredCommunes)
        ? incoming.preferredCommunes
        : [],
      preferredTypologies: Array.isArray(incoming.preferredTypologies)
        ? incoming.preferredTypologies
        : [],
      environmentPriorities: Array.isArray(incoming.environmentPriorities)
        ? incoming.environmentPriorities
        : [],
      meetingLogs: Array.isArray(incoming.meetingLogs) ? incoming.meetingLogs : [],
    };

    if (existingIdx >= 0) {
      store.clients[existingIdx] = savedProfile;
    } else {
      store.clients.unshift(savedProfile);
    }

    // Límite razonable para KV
    if (store.clients.length > 200) {
      store.clients = store.clients.slice(0, 200);
    }

    await writeClientsStore(store);

    const sorted = [...store.clients].sort((a, b) =>
      (b.updatedAt || "").localeCompare(a.updatedAt || "")
    );

    return NextResponse.json({
      profile: savedProfile,
      clients: sorted,
      storage: getAppKv() ? "cloudflare_kv" : "memory",
    });
  } catch (error) {
    console.error("Error guardando ficha de cliente:", error);
    return NextResponse.json(
      { error: "No se pudo guardar la ficha del cliente." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "Falta el parámetro id." },
        { status: 400 }
      );
    }

    const store = await readClientsStore();
    store.clients = store.clients.filter((c) => c.id !== id);
    await writeClientsStore(store);

    return NextResponse.json({
      ok: true,
      clients: store.clients,
    });
  } catch (error) {
    console.error("Error eliminando ficha de cliente:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la ficha." },
      { status: 500 }
    );
  }
}
