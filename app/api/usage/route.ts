import { NextResponse } from "next/server";
import {
  getUsageSummary,
  recordUsage,
  resetUsageStore,
  UsageEventType,
} from "@/lib/usage-tracker";

const ALLOWED_CLIENT_EVENTS: UsageEventType[] = ["maps_js"];

export async function GET() {
  try {
    return NextResponse.json(await getUsageSummary());
  } catch (error) {
    console.error("Error leyendo uso de APIs:", error);
    return NextResponse.json(
      { error: "No se pudo leer el consumo de APIs." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { event?: string; count?: number };
    const event = body?.event as UsageEventType;
    const count =
      typeof body?.count === "number" && body.count > 0 && body.count <= 20
        ? Math.round(body.count)
        : 1;

    if (!ALLOWED_CLIENT_EVENTS.includes(event)) {
      return NextResponse.json({ error: "Evento inválido." }, { status: 400 });
    }

    await recordUsage(event, count);
    return NextResponse.json(await getUsageSummary());
  } catch {
    return NextResponse.json(
      { error: "Error registrando uso." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  try {
    await resetUsageStore();
    return NextResponse.json(await getUsageSummary());
  } catch {
    return NextResponse.json(
      { error: "No se pudo reiniciar el contador." },
      { status: 500 }
    );
  }
}
