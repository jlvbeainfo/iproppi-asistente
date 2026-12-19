import { NextResponse } from "next/server";
import { loadProjectsLive } from "@/lib/projects";
import { clearUnitsCache } from "@/lib/iproppi-units";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const forceRefresh = searchParams.get("refresh") === "1";

    if (forceRefresh) {
      clearUnitsCache();
    }

    const { projects, source, syncedAt } = await loadProjectsLive({
      forceRefresh,
    });

    const communeCounts = new Map<string, number>();
    const developerCounts = new Map<string, number>();
    const deliveryYearSet = new Set<string>();

    for (const p of projects) {
      if (p.location) {
        communeCounts.set(p.location, (communeCounts.get(p.location) || 0) + 1);
      }
      if (p.developer_name) {
        developerCounts.set(
          p.developer_name,
          (developerCounts.get(p.developer_name) || 0) + 1
        );
      }
      if (p.delivery_type === "immediate") {
        deliveryYearSet.add("immediate");
      } else {
        const yearMatch =
          p.expected_delivery_date?.slice(0, 4) ||
          p.stage_label?.match(/20\d{2}/)?.[0];
        if (yearMatch) deliveryYearSet.add(yearMatch);
      }
    }

    const communes = Array.from(communeCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));

    const developers = Array.from(developerCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));

    const deliveryYears = Array.from(deliveryYearSet).sort((a, b) => {
      if (a === "immediate") return -1;
      if (b === "immediate") return 1;
      return a.localeCompare(b);
    });

    const prices = projects
      .map((p) => p.effective_price_uf)
      .filter((v) => v > 0);

    return NextResponse.json({
      total: projects.length,
      source,
      syncedAt,
      communes,
      developers,
      deliveryYears,
      minUf: prices.length ? Math.floor(Math.min(...prices)) : 0,
      maxUf: prices.length ? Math.ceil(Math.max(...prices)) : 0,
      projects,
    });
  } catch (error) {
    console.error("Error en GET /api/projects:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el catálogo de proyectos." },
      { status: 500 }
    );
  }
}
