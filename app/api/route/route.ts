import { NextResponse } from "next/server";
import { getWalkingRoute } from "@/lib/walking-routes";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const fromLat = Number(searchParams.get("fromLat"));
    const fromLng = Number(searchParams.get("fromLng"));
    const toLat = Number(searchParams.get("toLat"));
    const toLng = Number(searchParams.get("toLng"));

    if (
      [fromLat, fromLng, toLat, toLng].some(
        (n) => !Number.isFinite(n) || Number.isNaN(n)
      )
    ) {
      return NextResponse.json(
        { error: "Coordenadas inválidas para calcular la ruta." },
        { status: 400 }
      );
    }

    const route = await getWalkingRoute(fromLat, fromLng, toLat, toLng);
    return NextResponse.json(route);
  } catch (error) {
    console.error("Error en /api/route:", error);
    return NextResponse.json(
      { error: "No se pudo calcular la ruta peatonal." },
      { status: 500 }
    );
  }
}
