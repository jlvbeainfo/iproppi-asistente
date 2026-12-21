import { NextResponse } from "next/server";
import type { ClientProfile } from "@/lib/client-profile";
import {
  deleteClientById,
  listClientsSorted,
  upsertClientById,
} from "@/lib/clients-store";

export async function GET() {
  try {
    const { clients, storage } = await listClientsSorted();
    return NextResponse.json({
      clients,
      count: clients.length,
      storage,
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

    const { profile, clients, storage } = await upsertClientById(incoming);
    return NextResponse.json({
      profile,
      clients,
      storage,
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

    const clients = await deleteClientById(id);
    return NextResponse.json({
      ok: true,
      clients,
    });
  } catch (error) {
    console.error("Error eliminando ficha de cliente:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la ficha." },
      { status: 500 }
    );
  }
}
