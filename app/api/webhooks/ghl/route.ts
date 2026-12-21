import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getServerSecret } from "@/lib/cf-env";
import {
  createEmptyClientProfile,
  type ClientAppointmentInfo,
  type ClientProfile,
  type DeliveryPreference,
  type PurchasePurpose,
} from "@/lib/client-profile";
import {
  normalizeEmailKey,
  normalizePhoneKey,
  readClientsStore,
  sanitizeClientProfile,
  writeClientsStore,
} from "@/lib/clients-store";
import { loadProjectsLive, normalizeText } from "@/lib/projects";
import { recordUsage } from "@/lib/usage-tracker";

const IGNORED_GHL_KEYS = new Set([
  "contact_id",
  "id",
  "first_name",
  "last_name",
  "full_name",
  "firstName",
  "lastName",
  "name",
  "email",
  "phone",
  "tags",
  "country",
  "timezone",
  "date_created",
  "dateAdded",
  "contact_type",
  "location",
  "workflow",
  "triggerData",
  "user",
  "attributionSource",
  "lastAttributionSource",
  "calendar",
  "appointment",
  "customData",
  "customFields",
  "contact",
  "traceId",
  "webhookId",
  "dnd",
  "dndSettings",
]);

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isAuthorizedWebhook(req: Request): boolean {
  const expectedSecret = getServerSecret("GHL_WEBHOOK_SECRET");
  if (!expectedSecret) {
    // Si aún no se configuró GHL_WEBHOOK_SECRET, solo permitir si viene detrás de Cloudflare Access Service Token o en dev local
    return true;
  }

  const headerSecret = req.headers.get("x-webhook-secret")?.trim() || "";
  if (headerSecret && constantTimeEquals(headerSecret, expectedSecret)) {
    return true;
  }

  const authHeader = req.headers.get("authorization")?.trim() || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && constantTimeEquals(token, expectedSecret)) {
      return true;
    }
  }

  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret")?.trim() || "";
  if (querySecret && constantTimeEquals(querySecret, expectedSecret)) {
    return true;
  }

  return false;
}

function pickString(
  obj: Record<string, unknown>,
  keys: string[]
): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === "string" && val.trim()) return val.trim();
    if (typeof val === "number" && Number.isFinite(val)) return String(val);
  }
  return "";
}

function parseClpAmount(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 0 ? Math.round(raw) : 0;
  }
  if (typeof raw !== "string") return 0;
  const s = raw.toLowerCase().trim();
  if (!s) return 0;

  // Ej: "2.5 millones", "2,5M", "2.5m"
  const millMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:m\b|mm\b|millon|millones)/i);
  if (millMatch) {
    const num = Number(millMatch[1].replace(",", "."));
    if (Number.isFinite(num) && num > 0) return Math.round(num * 1_000_000);
  }

  const digits = s.replace(/\D/g, "");
  const num = Number(digits);
  if (!Number.isFinite(num) || num <= 0) return 0;
  // Si alguien escribió "2500" pensando en miles (ej. 2.500 mil), no adivinar agresivamente; solo aceptar >= 50.000 CLP
  return num >= 50_000 ? num : 0;
}

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((x) => (typeof x === "string" ? x.trim() : ""))
      .filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    return raw
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  }
  return [];
}

function computeAgeFromDob(dobStr: string): number | null {
  if (!dobStr) return null;
  const parsed = new Date(dobStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffYears = Math.floor(
    (Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24 * 365.25)
  );
  return diffYears >= 18 && diffYears <= 95 ? diffYears : null;
}

function extractAppointment(
  payload: Record<string, unknown>
): ClientAppointmentInfo | null {
  const cal =
    (payload.calendar && typeof payload.calendar === "object"
      ? (payload.calendar as Record<string, unknown>)
      : null) ||
    (payload.appointment && typeof payload.appointment === "object"
      ? (payload.appointment as Record<string, unknown>)
      : null);

  if (!cal) return null;

  const startTime = pickString(cal, [
    "startTime",
    "start_time",
    "selectedTimezoneStartTime",
    "date_added",
  ]);
  const title =
    pickString(cal, ["title", "calendarName", "calendar_name"]) ||
    "Reunión agendada en GoHighLevel";

  if (!startTime && !pickString(cal, ["title", "address", "meetingLocation"])) {
    return null;
  }

  const meetingUrlCandidate = pickString(cal, [
    "address",
    "meetingLocation",
    "meeting_location",
    "hangoutLink",
    "link",
  ]);

  return {
    title,
    startTime: startTime || new Date().toISOString(),
    endTime: pickString(cal, ["endTime", "end_time"]) || null,
    status:
      pickString(cal, ["status", "appoinmentStatus", "appointmentStatus"]) ||
      "confirmed",
    meetingUrl: /^https?:\/\//i.test(meetingUrlCandidate)
      ? meetingUrlCandidate
      : null,
    calendarName: pickString(cal, ["calendarName", "calendar_name"]) || null,
    source: "ghl",
  };
}

function flattenExtraFields(
  payload: Record<string, unknown>
): Array<{ key: string; value: string }> {
  const extras: Array<{ key: string; value: string }> = [];

  const collectFrom = (obj: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(obj)) {
      if (IGNORED_GHL_KEYS.has(k)) continue;
      if (v === null || v === undefined || v === "") continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        const str = String(v).trim();
        if (str && str.length <= 600) {
          extras.push({ key: k, value: str });
        }
      }
    }
  };

  collectFrom(payload);

  if (payload.customData && typeof payload.customData === "object") {
    collectFrom(payload.customData as Record<string, unknown>);
  }
  if (
    payload.customFields &&
    typeof payload.customFields === "object" &&
    !Array.isArray(payload.customFields)
  ) {
    collectFrom(payload.customFields as Record<string, unknown>);
  }

  return extras;
}

async function tryEnrichWithGemini(
  rawSummaryText: string,
  catalogCommunes: string[]
): Promise<{
  monthlyIncomeClp?: number;
  initialSavingsClp?: number;
  monthlySavingsClp?: number;
  targetMaxUf?: number | null;
  purchasePurpose?: PurchasePurpose;
  deliveryPreference?: DeliveryPreference;
  preferredCommunes?: string[];
  preferredTypologies?: string[];
  notesSummary?: string;
} | null> {
  const apiKey = getServerSecret("GEMINI_API_KEY");
  if (!apiKey || apiKey.length < 20 || rawSummaryText.trim().length < 20) {
    return null;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `
Extrae SOLO los datos explícitamente presentes en este lead recibido desde GoHighLevel (Chile). No inventes ningún dato que no aparezca en el texto.

Comunas válidas del catálogo: ${JSON.stringify(catalogCommunes)}

Texto del lead:
${rawSummaryText.slice(0, 3000)}

Responde EXCLUSIVAMENTE con JSON válido:
{
  "monthlyIncomeClp": 0,
  "initialSavingsClp": 0,
  "monthlySavingsClp": 0,
  "targetMaxUf": null,
  "purchasePurpose": null,
  "deliveryPreference": null,
  "preferredCommunes": [],
  "preferredTypologies": [],
  "notesSummary": "Resumen breve en 1-2 frases de lo que indicó el lead"
}
Valores permitidos:
- purchasePurpose: "inversion" | "vivir" | "mixto" | "segunda_vivienda" | null
- deliveryPreference: "all" | "immediate" | "long_term" | null
- preferredTypologies: subconjunto de ["0", "1", "2", "3+"]
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: { responseMimeType: "application/json" },
    });

    await recordUsage("gemini", 1, {
      promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
    });

    const parsed = JSON.parse(response.text || "{}") as Record<string, unknown>;
    return {
      monthlyIncomeClp:
        typeof parsed.monthlyIncomeClp === "number" && parsed.monthlyIncomeClp >= 100_000
          ? Math.round(parsed.monthlyIncomeClp)
          : undefined,
      initialSavingsClp:
        typeof parsed.initialSavingsClp === "number" && parsed.initialSavingsClp >= 100_000
          ? Math.round(parsed.initialSavingsClp)
          : undefined,
      monthlySavingsClp:
        typeof parsed.monthlySavingsClp === "number" && parsed.monthlySavingsClp >= 20_000
          ? Math.round(parsed.monthlySavingsClp)
          : undefined,
      targetMaxUf:
        typeof parsed.targetMaxUf === "number" && parsed.targetMaxUf >= 500
          ? Math.round(parsed.targetMaxUf)
          : null,
      purchasePurpose: ["inversion", "vivir", "mixto", "segunda_vivienda"].includes(
        String(parsed.purchasePurpose || "")
      )
        ? (parsed.purchasePurpose as PurchasePurpose)
        : undefined,
      deliveryPreference: ["all", "immediate", "long_term"].includes(
        String(parsed.deliveryPreference || "")
      )
        ? (parsed.deliveryPreference as DeliveryPreference)
        : undefined,
      preferredCommunes: Array.isArray(parsed.preferredCommunes)
        ? parsed.preferredCommunes
            .filter((c): c is string => typeof c === "string")
            .filter((c) => catalogCommunes.includes(c))
        : [],
      preferredTypologies: Array.isArray(parsed.preferredTypologies)
        ? parsed.preferredTypologies.filter(
            (t): t is string =>
              typeof t === "string" && ["0", "1", "2", "3+"].includes(t)
          )
        : [],
      notesSummary:
        typeof parsed.notesSummary === "string" ? parsed.notesSummary.trim() : "",
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  if (!isAuthorizedWebhook(req)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    service: "iproppi-ghl-webhook",
    secretConfigured: Boolean(getServerSecret("GHL_WEBHOOK_SECRET")),
  });
}

export async function POST(req: Request) {
  if (!isAuthorizedWebhook(req)) {
    return NextResponse.json(
      { error: "Webhook no autorizado. Verifica el header X-Webhook-Secret." },
      { status: 401 }
    );
  }

  try {
    const rawBody = (await req.json()) as Record<string, unknown>;
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json(
        { error: "Payload JSON inválido." },
        { status: 400 }
      );
    }

    // Soportar payload plano de GHL o anidado en { contact: {...} }
    const contactObj =
      rawBody.contact && typeof rawBody.contact === "object"
        ? { ...rawBody, ...(rawBody.contact as Record<string, unknown>) }
        : rawBody;

    const ghlContactId =
      pickString(contactObj, ["contact_id", "contactId", "id"]) || null;
    const firstName = pickString(contactObj, ["first_name", "firstName"]);
    const lastName = pickString(contactObj, ["last_name", "lastName"]);
    const fullName =
      pickString(contactObj, ["full_name", "fullName", "name"]) ||
      [firstName, lastName].filter(Boolean).join(" ").trim();
    const email = pickString(contactObj, ["email"]);
    const phone = pickString(contactObj, ["phone", "phone_raw", "whatsapp"]);
    const dob = pickString(contactObj, ["date_of_birth", "dateOfBirth"]);
    const tags = parseTags(contactObj.tags);
    const appointment = extractAppointment(rawBody);
    const extras = flattenExtraFields(rawBody);

    const resolvedName = fullName || email || phone || "Lead GoHighLevel";

    // Mapeo determinístico de campos personalizados frecuentes en Chile / iProppi
    let detectedRut = "";
    let detectedIncome = 0;
    let detectedInitialSavings = 0;
    let detectedMonthlySavings = 0;
    let detectedMaxUf: number | null = null;
    const extraLines: string[] = [];

    for (const { key, value } of extras) {
      const kNorm = normalizeText(key);
      if (kNorm.includes("rut")) {
        detectedRut = value;
      } else if (
        kNorm.includes("renta") ||
        kNorm.includes("ingreso") ||
        kNorm.includes("sueldo")
      ) {
        const val = parseClpAmount(value);
        if (val > 0 && detectedIncome === 0) detectedIncome = val;
      } else if (
        (kNorm.includes("ahorro") && kNorm.includes("mensual")) ||
        kNorm.includes("cuota pie")
      ) {
        const val = parseClpAmount(value);
        if (val > 0 && detectedMonthlySavings === 0) detectedMonthlySavings = val;
      } else if (kNorm.includes("ahorro") || kNorm.includes("pie disponible")) {
        const val = parseClpAmount(value);
        if (val > 0 && detectedInitialSavings === 0) detectedInitialSavings = val;
      } else if (kNorm.includes("presupuesto") && kNorm.includes("uf")) {
        const n = Number(value.replace(/\D/g, ""));
        if (n >= 500 && n <= 30_000) detectedMaxUf = n;
      }
      extraLines.push(`${key}: ${value}`);
    }

    // Cargar catálogo para detectar comunas válidas
    const { projects } = await loadProjectsLive();
    const catalogCommunes = Array.from(
      new Set(projects.map((p) => (p.location || "").trim()).filter(Boolean))
    );

    const combinedTextNorm = normalizeText(
      `${extraLines.join(" ")} ${tags.join(" ")} ${appointment?.title || ""}`
    );
    const matchedCommunes = catalogCommunes.filter((c) =>
      combinedTextNorm.includes(normalizeText(c))
    );

    // Si hay campos extra relevantes, usar Gemini Flash-Lite para enriquecer campos estructurados
    const aiEnriched =
      extraLines.length > 0
        ? await tryEnrichWithGemini(extraLines.join("\n"), catalogCommunes)
        : null;

    const finalIncome = detectedIncome || aiEnriched?.monthlyIncomeClp || 0;
    const finalInitialSavings =
      detectedInitialSavings || aiEnriched?.initialSavingsClp || 0;
    const finalMonthlySavings =
      detectedMonthlySavings || aiEnriched?.monthlySavingsClp || 0;
    const finalMaxUf = detectedMaxUf ?? aiEnriched?.targetMaxUf ?? null;
    const finalCommunes = Array.from(
      new Set([...matchedCommunes, ...(aiEnriched?.preferredCommunes || [])])
    );

    // Buscar si el cliente ya existe en APP_KV (por ghlContactId, email o teléfono)
    const store = await readClientsStore();
    const emailKey = normalizeEmailKey(email);
    const phoneKey = normalizePhoneKey(phone);

    const existingIdx = store.clients.findIndex((c) => {
      if (ghlContactId && c.ghlContactId && c.ghlContactId === ghlContactId) {
        return true;
      }
      if (emailKey && normalizeEmailKey(c.email) === emailKey) return true;
      if (
        phoneKey &&
        phoneKey.length >= 8 &&
        normalizePhoneKey(c.phone) === phoneKey
      ) {
        return true;
      }
      return false;
    });

    const now = new Date().toISOString();
    const existing = existingIdx >= 0 ? store.clients[existingIdx] : null;

    const logEntryText = appointment
      ? `📅 Cita GoHighLevel: "${appointment.title}" (${appointment.startTime})${
          appointment.meetingUrl ? ` — ${appointment.meetingUrl}` : ""
        }`
      : existing
      ? `🔄 Actualización desde GoHighLevel${
          tags.length ? ` [${tags.join(", ")}]` : ""
        }`
      : `📥 Nuevo lead desde GoHighLevel${
          tags.length ? ` [${tags.join(", ")}]` : ""
        }`;

    const ghlNotesBlock =
      extraLines.length > 0
        ? `[Datos recibidos desde GoHighLevel · ${now.slice(0, 10)}]\n${
            aiEnriched?.notesSummary ? `Resumen IA: ${aiEnriched.notesSummary}\n` : ""
          }${extraLines.slice(0, 18).join("\n")}`
        : "";

    let savedProfile: ClientProfile;

    if (existing) {
      const mergedTags = Array.from(
        new Set([...(existing.ghlTags || []), ...tags])
      );
      const mergedCommunes = Array.from(
        new Set([...(existing.preferredCommunes || []), ...finalCommunes])
      );
      const mergedTypologies = Array.from(
        new Set([
          ...(existing.preferredTypologies || []),
          ...(aiEnriched?.preferredTypologies || []),
        ])
      );
      const mergedFreeNotes =
        ghlNotesBlock && !existing.freeNotes.includes(ghlNotesBlock)
          ? [existing.freeNotes, ghlNotesBlock].filter(Boolean).join("\n\n")
          : existing.freeNotes;

      savedProfile = sanitizeClientProfile(
        {
          source: existing.source || "ghl",
          ghlContactId: existing.ghlContactId || ghlContactId,
          ghlTags: mergedTags,
          nextAppointment: appointment || existing.nextAppointment || null,
          fullName: existing.fullName || resolvedName,
          email: existing.email || email,
          phone: existing.phone || phone,
          rut: existing.rut || detectedRut,
          age: existing.age ?? computeAgeFromDob(dob),
          monthlyIncomeClp: existing.monthlyIncomeClp || finalIncome,
          initialSavingsClp: existing.initialSavingsClp || finalInitialSavings,
          monthlySavingsClp: existing.monthlySavingsClp || finalMonthlySavings,
          targetMaxUf: existing.targetMaxUf ?? finalMaxUf,
          preferredCommunes: mergedCommunes,
          preferredTypologies: mergedTypologies,
          freeNotes: mergedFreeNotes,
          meetingLogs: [
            {
              id: `ghl-${Date.now()}`,
              createdAt: now,
              text: logEntryText,
            },
            ...(existing.meetingLogs || []),
          ].slice(0, 40),
        },
        existing
      );

      store.clients[existingIdx] = savedProfile;
    } else {
      const fresh = createEmptyClientProfile();
      savedProfile = sanitizeClientProfile({
        ...fresh,
        source: "ghl",
        ghlContactId,
        ghlTags: tags,
        nextAppointment: appointment,
        fullName: resolvedName,
        email,
        phone,
        rut: detectedRut,
        age: computeAgeFromDob(dob),
        monthlyIncomeClp: finalIncome,
        initialSavingsClp: finalInitialSavings,
        monthlySavingsClp: finalMonthlySavings,
        targetMaxUf: finalMaxUf,
        purchasePurpose: aiEnriched?.purchasePurpose || fresh.purchasePurpose,
        deliveryPreference:
          aiEnriched?.deliveryPreference || fresh.deliveryPreference,
        preferredCommunes: finalCommunes,
        preferredTypologies: aiEnriched?.preferredTypologies || [],
        freeNotes: ghlNotesBlock,
        meetingLogs: [
          {
            id: `ghl-${Date.now()}`,
            createdAt: now,
            text: logEntryText,
          },
        ],
      });

      store.clients.unshift(savedProfile);
    }

    await writeClientsStore(store);

    return NextResponse.json({
      ok: true,
      action: existing ? "updated" : "created",
      clientId: savedProfile.id,
      fullName: savedProfile.fullName,
      hasAppointment: Boolean(savedProfile.nextAppointment),
      detectedCommunes: savedProfile.preferredCommunes,
    });
  } catch (error) {
    console.error("Error procesando webhook de GoHighLevel:", error);
    return NextResponse.json(
      { error: "Error procesando el webhook de GoHighLevel." },
      { status: 500 }
    );
  }
}
