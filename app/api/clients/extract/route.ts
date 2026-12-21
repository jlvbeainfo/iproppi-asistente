import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getServerSecret } from "@/lib/cf-env";
import { loadProjectsLive, normalizeText } from "@/lib/projects";
import { recordUsage } from "@/lib/usage-tracker";
import type {
  ClientDebtItem,
  ClientProfile,
  CommercialBenefitPref,
  CreditHistoryStatus,
  DebtType,
  DeliveryPreference,
  EmploymentType,
  EnvironmentPriority,
  FloorPreference,
  MaritalStatus,
  OrientationPreference,
  PreApprovalStatus,
  PurchasePurpose,
  RequirementLevel,
} from "@/lib/client-profile";

const VALID_MARITAL: MaritalStatus[] = [
  "soltero",
  "casado",
  "conviviente_civil",
  "divorciado",
  "viudo",
];
const VALID_PURPOSE: PurchasePurpose[] = [
  "inversion",
  "vivir",
  "mixto",
  "segunda_vivienda",
];
const VALID_EMPLOYMENT: EmploymentType[] = [
  "dependiente_indefinido",
  "dependiente_plazo_fijo",
  "independiente",
  "empresario",
  "rentista_jubilado",
];
const VALID_CREDIT: CreditHistoryStatus[] = [
  "limpio",
  "regularizando",
  "observaciones",
];
const VALID_PREAPPROVAL: PreApprovalStatus[] = [
  "no_tiene",
  "en_tramite",
  "aprobada",
];
const VALID_COMMUTE = ["metro_transporte", "auto", "mixto", "remoto"] as const;
const VALID_DELIVERY: DeliveryPreference[] = ["all", "immediate", "long_term"];
const VALID_REQ: RequirementLevel[] = ["no_requiere", "deseable", "obligatorio"];
const VALID_ORIENTATION: OrientationPreference[] = [
  "indiferente",
  "Norte",
  "Nor-Oriente",
  "Nor-Poniente",
  "Oriente",
  "Poniente",
  "Sur",
];
const VALID_FLOOR: FloorPreference[] = [
  "indiferente",
  "bajos",
  "medios",
  "altos",
];
const VALID_BENEFIT: CommercialBenefitPref[] = [
  "indiferente",
  "bono_pie",
  "aagg",
  "ambos",
];
const VALID_ENV: EnvironmentPriority[] = [
  "metro",
  "salud",
  "supermercado",
  "parque",
  "educacion",
  "comercio",
];
const VALID_DEBT_TYPE: DebtType[] = [
  "consumo",
  "tarjeta",
  "automotriz",
  "hipotecario",
  "cae",
  "linea_credito",
  "otra",
];

function parseImageDataUrl(
  dataUrl?: string
): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const data = match[2].replace(/\s+/g, "");
  // Máximo ~6MB en base64
  if (data.length < 32 || data.length > 8_500_000) return null;
  return { mimeType, data };
}

function asPositiveInt(val: unknown, min = 1, max = 500_000_000): number | null {
  if (typeof val === "number" && Number.isFinite(val)) {
    const r = Math.round(val);
    return r >= min && r <= max ? r : null;
  }
  if (typeof val === "string") {
    const d = val.replace(/\D/g, "");
    if (!d) return null;
    const n = Number(d);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : null;
  }
  return null;
}

function extractFallbackFromText(
  rawText: string,
  catalogCommunes: string[]
): {
  extracted: Partial<ClientProfile>;
  detectedFields: string[];
} {
  const extracted: Partial<ClientProfile> = {};
  const detectedFields: string[] = [];

  const emailMatch = rawText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailMatch) {
    extracted.email = emailMatch[0].trim();
    detectedFields.push("Email");
  }

  const phoneMatch = rawText.match(/(?:\+?56\s*9|\b9)[\s.-]?\d{4}[\s.-]?\d{4}\b/);
  if (phoneMatch) {
    extracted.phone = phoneMatch[0].trim();
    detectedFields.push("Teléfono");
  }

  const rutMatch = rawText.match(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/);
  if (rutMatch) {
    extracted.rut = rutMatch[0].trim();
    detectedFields.push("RUT");
  }

  const textNorm = normalizeText(rawText);
  const communes = catalogCommunes.filter((c) =>
    textNorm.includes(normalizeText(c))
  );
  if (communes.length > 0) {
    extracted.preferredCommunes = communes;
    detectedFields.push(`Comunas (${communes.join(", ")})`);
  }

  if (rawText.trim()) {
    extracted.freeNotes = rawText.trim().slice(0, 2000);
    detectedFields.push("Notas");
  }

  return { extracted, detectedFields };
}

function sanitizeExtractedPayload(
  raw: Record<string, unknown>,
  catalogCommunes: string[]
): {
  extracted: Partial<ClientProfile>;
  detectedFields: string[];
} {
  const extracted: Partial<ClientProfile> = {};
  const detectedFields: string[] = [];

  const str = (key: string): string => {
    const v = raw[key];
    return typeof v === "string" ? v.trim() : "";
  };

  const fullName = str("fullName");
  if (fullName) {
    extracted.fullName = fullName;
    detectedFields.push(`Nombre (${fullName})`);
  }

  const rut = str("rut");
  if (rut) {
    extracted.rut = rut;
    detectedFields.push("RUT");
  }

  const phone = str("phone");
  if (phone) {
    extracted.phone = phone;
    detectedFields.push("Teléfono");
  }

  const email = str("email");
  if (email) {
    extracted.email = email;
    detectedFields.push("Email");
  }

  const age = asPositiveInt(raw.age, 18, 90);
  if (age !== null) {
    extracted.age = age;
    detectedFields.push(`Edad (${age})`);
  }

  if (VALID_MARITAL.includes(raw.maritalStatus as MaritalStatus)) {
    extracted.maritalStatus = raw.maritalStatus as MaritalStatus;
    detectedFields.push("Estado civil");
  }

  if (VALID_PURPOSE.includes(raw.purchasePurpose as PurchasePurpose)) {
    extracted.purchasePurpose = raw.purchasePurpose as PurchasePurpose;
    detectedFields.push(`Objetivo (${raw.purchasePurpose})`);
  }

  const adults = asPositiveInt(raw.adultsCount, 1, 10);
  if (adults !== null) {
    extracted.adultsCount = adults;
  }

  const children = asPositiveInt(raw.childrenCount, 0, 10);
  if (children !== null && children > 0) {
    extracted.childrenCount = children;
    detectedFields.push(`Hijos (${children})`);
  }

  const childrenAges = str("childrenAges");
  if (childrenAges) extracted.childrenAges = childrenAges;

  if (raw.hasPets === true) {
    extracted.hasPets = true;
    const petsDetail = str("petsDetail");
    if (petsDetail) extracted.petsDetail = petsDetail;
    detectedFields.push("Mascotas");
  }

  if (
    VALID_COMMUTE.includes(
      raw.commuteMode as (typeof VALID_COMMUTE)[number]
    )
  ) {
    extracted.commuteMode = raw.commuteMode as ClientProfile["commuteMode"];
  }

  const workOrStudyZone = str("workOrStudyZone");
  if (workOrStudyZone) extracted.workOrStudyZone = workOrStudyZone;

  if (VALID_EMPLOYMENT.includes(raw.employmentType as EmploymentType)) {
    extracted.employmentType = raw.employmentType as EmploymentType;
    detectedFields.push("Situación laboral");
  }

  const seniority = asPositiveInt(raw.jobSeniorityMonths, 1, 600);
  if (seniority !== null) {
    extracted.jobSeniorityMonths = seniority;
    detectedFields.push(`Antigüedad (${seniority}m)`);
  }

  const income = asPositiveInt(raw.monthlyIncomeClp, 100_000, 200_000_000);
  if (income !== null) {
    extracted.monthlyIncomeClp = income;
    detectedFields.push(`Renta ($${income.toLocaleString("es-CL")})`);
  }

  if (raw.coBorrowerEnabled === true) {
    extracted.coBorrowerEnabled = true;
    const rel = str("coBorrowerRelation");
    if (rel) extracted.coBorrowerRelation = rel;
    const coInc = asPositiveInt(raw.coBorrowerIncomeClp, 100_000, 200_000_000);
    if (coInc !== null) extracted.coBorrowerIncomeClp = coInc;
    detectedFields.push("Complementa renta");
  }

  const initSav = asPositiveInt(raw.initialSavingsClp, 50_000, 500_000_000);
  if (initSav !== null) {
    extracted.initialSavingsClp = initSav;
    detectedFields.push(`Ahorro inicial ($${initSav.toLocaleString("es-CL")})`);
  }

  const monSav = asPositiveInt(raw.monthlySavingsClp, 20_000, 50_000_000);
  if (monSav !== null) {
    extracted.monthlySavingsClp = monSav;
    detectedFields.push(`Ahorro mensual ($${monSav.toLocaleString("es-CL")})`);
  }

  if (VALID_CREDIT.includes(raw.creditHistory as CreditHistoryStatus)) {
    extracted.creditHistory = raw.creditHistory as CreditHistoryStatus;
    detectedFields.push("Historial comercial");
  }
  const creditNotes = str("creditHistoryNotes");
  if (creditNotes) extracted.creditHistoryNotes = creditNotes;

  if (VALID_PREAPPROVAL.includes(raw.preApprovalStatus as PreApprovalStatus)) {
    extracted.preApprovalStatus = raw.preApprovalStatus as PreApprovalStatus;
    const bank = str("preApprovalBank");
    if (bank) extracted.preApprovalBank = bank;
    const maxUf = asPositiveInt(raw.preApprovalMaxUf, 500, 50_000);
    if (maxUf !== null) extracted.preApprovalMaxUf = maxUf;
    if (raw.preApprovalStatus !== "no_tiene") {
      detectedFields.push("Preaprobación bancaria");
    }
  }

  const existingProps = asPositiveInt(raw.existingPropertiesCount, 1, 20);
  if (existingProps !== null) {
    extracted.existingPropertiesCount = existingProps;
    detectedFields.push(`Propiedades actuales (${existingProps})`);
  }

  // Deudas detalladas
  if (Array.isArray(raw.debts) && raw.debts.length > 0) {
    const cleanDebts: ClientDebtItem[] = [];
    for (let i = 0; i < raw.debts.length; i++) {
      const d = raw.debts[i] as Record<string, unknown>;
      if (!d || typeof d !== "object") continue;
      const monthly = asPositiveInt(d.monthlyPaymentClp, 1_000, 50_000_000);
      const balance = asPositiveInt(d.remainingBalanceClp, 10_000, 500_000_000);
      if (monthly === null && balance === null) continue;
      cleanDebts.push({
        id: `ai-debt-${Date.now()}-${i}`,
        type: VALID_DEBT_TYPE.includes(d.type as DebtType)
          ? (d.type as DebtType)
          : "otra",
        institution:
          typeof d.institution === "string" ? d.institution.trim() : "",
        monthlyPaymentClp: monthly ?? 0,
        remainingBalanceClp: balance,
        remainingMonths: asPositiveInt(d.remainingMonths, 1, 360),
        canPrepay: Boolean(d.canPrepay),
        notes: typeof d.notes === "string" ? d.notes.trim() : "",
      });
    }
    if (cleanDebts.length > 0) {
      extracted.debts = cleanDebts;
      detectedFields.push(
        `Deudas (${cleanDebts.length} ${cleanDebts.length === 1 ? "ítem" : "ítems"})`
      );
    }
  }

  // Preferencias
  if (Array.isArray(raw.preferredCommunes)) {
    const matched = raw.preferredCommunes
      .filter((c): c is string => typeof c === "string")
      .map((c) => {
        const norm = normalizeText(c);
        return catalogCommunes.find(
          (cat) => normalizeText(cat) === norm || normalizeText(cat).includes(norm)
        );
      })
      .filter((c): c is string => Boolean(c));
    const unique = Array.from(new Set(matched));
    if (unique.length > 0) {
      extracted.preferredCommunes = unique;
      detectedFields.push(`Comunas (${unique.join(", ")})`);
    }
  }

  const otherLocations = str("otherLocations");
  if (otherLocations) extracted.otherLocations = otherLocations;

  if (Array.isArray(raw.preferredTypologies)) {
    const validT = Array.from(
      new Set(
        raw.preferredTypologies.filter(
          (t): t is string =>
            typeof t === "string" && ["0", "1", "2", "3+"].includes(t)
        )
      )
    );
    if (validT.length > 0) {
      extracted.preferredTypologies = validT;
      detectedFields.push(`Tipologías (${validT.join(", ")})`);
    }
  }

  if (VALID_DELIVERY.includes(raw.deliveryPreference as DeliveryPreference)) {
    extracted.deliveryPreference = raw.deliveryPreference as DeliveryPreference;
    if (raw.deliveryPreference !== "all") {
      detectedFields.push("Tipo de entrega");
    }
  }

  const maxYear = asPositiveInt(raw.maxDeliveryYear, 2025, 2035);
  if (maxYear !== null) extracted.maxDeliveryYear = maxYear;

  const targetMaxUf = asPositiveInt(raw.targetMaxUf, 500, 50_000);
  if (targetMaxUf !== null) {
    extracted.targetMaxUf = targetMaxUf;
    detectedFields.push(`Presupuesto (${targetMaxUf.toLocaleString("es-CL")} UF)`);
  }

  const minArea = asPositiveInt(raw.minAreaM2, 15, 500);
  if (minArea !== null) extracted.minAreaM2 = minArea;

  if (VALID_REQ.includes(raw.parkingRequirement as RequirementLevel)) {
    extracted.parkingRequirement = raw.parkingRequirement as RequirementLevel;
  }
  if (VALID_REQ.includes(raw.storageRequirement as RequirementLevel)) {
    extracted.storageRequirement = raw.storageRequirement as RequirementLevel;
  }
  if (
    VALID_ORIENTATION.includes(
      raw.orientationPreference as OrientationPreference
    )
  ) {
    extracted.orientationPreference =
      raw.orientationPreference as OrientationPreference;
  }
  if (VALID_FLOOR.includes(raw.floorPreference as FloorPreference)) {
    extracted.floorPreference = raw.floorPreference as FloorPreference;
  }
  if (VALID_BENEFIT.includes(raw.commercialBenefitPref as CommercialBenefitPref)) {
    extracted.commercialBenefitPref =
      raw.commercialBenefitPref as CommercialBenefitPref;
  }

  if (Array.isArray(raw.environmentPriorities)) {
    const envList = Array.from(
      new Set(
        raw.environmentPriorities.filter((e): e is EnvironmentPriority =>
          VALID_ENV.includes(e as EnvironmentPriority)
        )
      )
    );
    if (envList.length > 0) extracted.environmentPriorities = envList;
  }

  const freeNotes = str("freeNotes");
  if (freeNotes) {
    extracted.freeNotes = freeNotes;
    detectedFields.push("Notas y contexto");
  }

  return { extracted, detectedFields };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      rawText?: string;
      imageDataUrl?: string;
    };

    const rawText = typeof body?.rawText === "string" ? body.rawText.trim() : "";
    const imagePart = parseImageDataUrl(body?.imageDataUrl);

    if (!rawText && !imagePart) {
      return NextResponse.json(
        {
          error:
            "Pega el texto del lead (desde GoHighLevel, WhatsApp o correo) o sube/pega una captura de pantalla.",
        },
        { status: 400 }
      );
    }

    const { projects } = await loadProjectsLive();
    const catalogCommunes = Array.from(
      new Set(projects.map((p) => (p.location || "").trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "es"));

    const apiKey = getServerSecret("GEMINI_API_KEY");
    if (!apiKey || apiKey.length < 20) {
      const fb = extractFallbackFromText(rawText, catalogCommunes);
      return NextResponse.json({
        mode: "local_fallback",
        extracted: fb.extracted,
        detectedFields: fb.detectedFields,
        notice:
          "GEMINI_API_KEY no configurada; se aplicó extracción básica por texto.",
      });
    }

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `
Eres un asistente experto en gestión inmobiliaria en Chile.
Analiza el texto y/o la captura de pantalla entregada (puede venir del dashboard de GoHighLevel, de un formulario de iProppi, de WhatsApp o de un correo) y extrae ÚNICAMENTE los datos que estén explícitamente presentes o claramente visibles.

REGLAS ESTRICTAS:
- NO inventes ni adivines datos que no aparezcan: deja el campo en null si no se menciona.
- Convierte montos chilenos a pesos CLP enteros (ej: "$2,5 millones" -> 2500000, "2.2M" -> 2200000, "350 lucas" -> 350000).
- Para "preferredCommunes", devuelve solo nombres que coincidan con esta lista del catálogo de iProppi: ${JSON.stringify(catalogCommunes)}. Si menciona otra comuna o estación de Metro fuera de esa lista, ponla en "otherLocations".
- Si aparecen fechas de citas agendadas, etiquetas, comentarios del lead, objeciones o información cualitativa adicional, inclúyelos ordenadamente en "freeNotes".

${rawText ? `TEXTO PEGADO:\n"""\n${rawText.slice(0, 8000)}\n"""\n` : ""}
${imagePart ? "ADJUNTO: Captura de pantalla del lead/conversación (lee cuidadosamente todos los campos visibles).\n" : ""}

Responde EXCLUSIVAMENTE con un JSON válido con esta estructura (usa null en los campos que no aparezcan):
{
  "fullName": string | null,
  "rut": string | null,
  "phone": string | null,
  "email": string | null,
  "age": number | null,
  "maritalStatus": "soltero" | "casado" | "conviviente_civil" | "divorciado" | "viudo" | null,
  "purchasePurpose": "inversion" | "vivir" | "mixto" | "segunda_vivienda" | null,
  "adultsCount": number | null,
  "childrenCount": number | null,
  "childrenAges": string | null,
  "hasPets": boolean | null,
  "petsDetail": string | null,
  "commuteMode": "metro_transporte" | "auto" | "mixto" | "remoto" | null,
  "workOrStudyZone": string | null,
  "employmentType": "dependiente_indefinido" | "dependiente_plazo_fijo" | "independiente" | "empresario" | "rentista_jubilado" | null,
  "jobSeniorityMonths": number | null,
  "monthlyIncomeClp": number | null,
  "coBorrowerEnabled": boolean | null,
  "coBorrowerRelation": string | null,
  "coBorrowerIncomeClp": number | null,
  "initialSavingsClp": number | null,
  "monthlySavingsClp": number | null,
  "creditHistory": "limpio" | "regularizando" | "observaciones" | null,
  "creditHistoryNotes": string | null,
  "preApprovalStatus": "no_tiene" | "en_tramite" | "aprobada" | null,
  "preApprovalBank": string | null,
  "preApprovalMaxUf": number | null,
  "existingPropertiesCount": number | null,
  "debts": [
    {
      "type": "consumo" | "tarjeta" | "automotriz" | "hipotecario" | "cae" | "linea_credito" | "otra",
      "institution": string,
      "monthlyPaymentClp": number,
      "remainingBalanceClp": number | null,
      "remainingMonths": number | null,
      "canPrepay": boolean,
      "notes": string
    }
  ],
  "preferredCommunes": string[],
  "otherLocations": string | null,
  "preferredTypologies": ("0" | "1" | "2" | "3+")[],
  "deliveryPreference": "all" | "immediate" | "long_term" | null,
  "maxDeliveryYear": number | null,
  "targetMaxUf": number | null,
  "minAreaM2": number | null,
  "parkingRequirement": "no_requiere" | "deseable" | "obligatorio" | null,
  "storageRequirement": "no_requiere" | "deseable" | "obligatorio" | null,
  "orientationPreference": "indiferente" | "Norte" | "Nor-Oriente" | "Nor-Poniente" | "Oriente" | "Poniente" | "Sur" | null,
  "floorPreference": "indiferente" | "bajos" | "medios" | "altos" | null,
  "commercialBenefitPref": "indiferente" | "bono_pie" | "aagg" | "ambos" | null,
  "environmentPriorities": ("metro" | "salud" | "supermercado" | "parque" | "educacion" | "comercio")[],
  "freeNotes": string | null
}
`;

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }];
    if (imagePart) {
      parts.push({ inlineData: imagePart });
    }

    const modelCandidates = imagePart
      ? ["gemini-3.5-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"]
      : ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-latest"];

    let parsedJson: Record<string, unknown> | null = null;
    let modelUsed = "";
    let lastErr: unknown = null;

    for (const modelName of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: "user", parts }],
          config: { responseMimeType: "application/json" },
        });

        await recordUsage("gemini", 1, {
          promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
        });

        const parsed = JSON.parse(response.text || "{}") as Record<
          string,
          unknown
        >;
        if (parsed && typeof parsed === "object") {
          parsedJson = parsed;
          modelUsed = modelName;
          break;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    if (!parsedJson) {
      console.warn("Gemini extract fallback:", lastErr);
      const fb = extractFallbackFromText(rawText, catalogCommunes);
      return NextResponse.json({
        mode: "local_fallback",
        extracted: fb.extracted,
        detectedFields: fb.detectedFields,
        notice:
          "No se pudo conectar con Gemini para la extracción; se aplicó extracción básica de texto.",
      });
    }

    const { extracted, detectedFields } = sanitizeExtractedPayload(
      parsedJson,
      catalogCommunes
    );

    return NextResponse.json({
      mode: "gemini",
      modelUsed,
      extracted,
      detectedFields,
    });
  } catch (error) {
    console.error("Error en /api/clients/extract:", error);
    return NextResponse.json(
      { error: "No se pudieron extraer los datos del lead." },
      { status: 500 }
    );
  }
}
