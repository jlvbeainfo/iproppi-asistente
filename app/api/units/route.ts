import { NextResponse } from "next/server";
import { getProjectUnitsSummary } from "@/lib/iproppi-units";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId")?.trim();
    const maxUfParam = searchParams.get("maxUf");
    const bedroomsParam = searchParams.get("bedrooms");

    if (!projectId) {
      return NextResponse.json(
        { error: "Falta projectId." },
        { status: 400 }
      );
    }

    const summary = await getProjectUnitsSummary(projectId, {
      maxUf: maxUfParam ? Number(maxUfParam) : null,
      bedrooms: bedroomsParam || "all",
    });

    if (!summary) {
      return NextResponse.json(
        { error: "No se pudo obtener el stock en vivo de este proyecto." },
        { status: 502 }
      );
    }

    return NextResponse.json(summary);
  } catch (error) {
    console.error("Error en GET /api/units:", error);
    return NextResponse.json(
      { error: "Error consultando unidades disponibles." },
      { status: 500 }
    );
  }
}
