# Asistente de Inversión Inmobiliaria iProppi

Aplicación web privada para asesoría inmobiliaria en Chile. Permite evaluar clientes, recomendar las **2 mejores opciones** de departamentos nuevos según ubicación, presupuesto y perfil financiero, explorar el catálogo actualizado en vivo desde iProppi, visualizar rutas peatonales reales hacia puntos de interés en Google Maps y monitorear el consumo de la capa gratuita de las APIs.

- **Producción:** `https://assist.eainfospa.cl` *(protegida con Cloudflare Access Zero Trust)*

---

## Funcionalidades implementadas

### 1. Ficha Integral del Cliente + Asesor Gemini IA
- **CRM ligero privado en Cloudflare KV:** crea, guarda, edita y gestiona fichas completas de clientes en `APP_KV` (`/api/clients`).
- **Captura de perfil 360°:** datos personales y contacto, objetivo de compra (inversión, vivir, mixto, segunda vivienda), grupo familiar (adultos, hijos y edades, mascotas), movilidad y zona de trabajo/estudio, situación laboral y antigüedad, renta líquida + codeudor (complementación de renta), ahorro inicial y mensual, historial comercial / Dicom, preaprobación bancaria, propiedades actuales (DFL-2) y parámetros de simulación hipotecaria.
- **Detalle itemizado de deudas vigentes:** registra cada crédito (consumo, tarjetas, automotriz, hipotecario, CAE, línea de crédito) con cuota mensual, saldo, **meses restantes** y si es prepagable. Si existen deudas cortas que vencen antes de la entrega futura de un proyecto, el sistema calcula automáticamente la mejora en la capacidad de compra al escriturar.
- **Preferencias detalladas y notas libres:** multi-selector de comunas del catálogo, tipologías, tipo/año de entrega, presupuesto UF, m² mínimos, estacionamiento, bodega, orientación, piso, beneficios comerciales (Bono Pie / AAGG), prioridades de entorno, **notas libres del corredor** y **bitácora de reuniones con fecha**.
- **Recomendación de unidad exacta con Gemini (`/api/client-advisor`):** evalúa todo el catálogo en vivo, consulta el **stock real de departamentos** de los mejores candidatos, cruza la ficha completa + notas con Gemini (`gemini-3.5-flash` → `gemini-3.5-flash-lite` → `gemini-flash-latest` + respaldo local) y entrega: diagnóstico estratégico del cliente, el **Mejor Departamento #1** (con código de unidad, piso, orientación, m², precio UF, dividendo, pie y cuota mensual de pie), 2 alternativas complementarias, plan de acción del corredor y mensaje personalizado para WhatsApp.

### 2. Asistente IA + Mapa Interactivo (Top 2)
- **Búsqueda inteligente por perfil de cliente:** soporta una o varias comunas simultáneas (con priorización estricta por comuna), direcciones o estaciones de Metro, presupuesto máximo en UF, radio en km, tipo de entrega, dormitorios y notas libres del cliente.
- **Motor de recomendación con IA + respaldo local:** utiliza Google Gemini (`gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-flash-latest`) para seleccionar el **Top 2**, explicar puntos fuertes/alertas y redactar un **mensaje listo para WhatsApp**. Si la API no está disponible o sin cuota, activa automáticamente un motor de scoring local.
- **Stock real de unidades en vivo:** consulta las unidades disponibles de cada proyecto directamente desde el endpoint de iProppi (`/apartments/projects/{id}/apartments/?page_size=500`), mostrando códigos, pisos, tipologías, m², orientaciones y precios reales en UF.
- **Mapa interactivo con Google Maps JS** *(con fallback a Leaflet)*:
  - **Panel lateral derecho integrado** con la ficha detallada de cada proyecto, POIs cercanos y stock de unidades (se mantiene visible incluso en modo **pantalla completa**).
  - **Botón de Líneas de Metro** usando la capa oficial de transporte (`google.maps.TransitLayer`).
  - **Google Street View** integrado para inspeccionar el entorno de cada proyecto.
  - **Puntos de Interés (POIs) cercanos:** Metro, hospitales/salud, supermercados, parques, universidades y centros comerciales usando **Google Places API (New)** en nivel **Pro** (sin campo `rating`, para aprovechar la cuota gratuita de 5.000 consultas/mes) más un índice local verificado de Chile (`lib/chile-pois.ts`).
  - **Distancias y rutas peatonales reales por calle:** calcula tiempos y distancias caminando mediante **OSRM Foot** (`routing.openstreetmap.de/routed-foot`) y dibuja el recorrido exacto por veredas/calles en el mapa al seleccionar un POI, con encuadre suave sin rebotes de zoom.

### 3. Buscador de Catálogo Sincronizado en Vivo
- **Sincronización automática con iProppi:** obtiene los proyectos en vivo desde `https://soybroker-api-iproppi.onrender.com/apartments/projects/` con caché de 30 minutos, respaldo persistente en **Cloudflare KV** y fallback estático en `data/proyectos.json`. Incluye botón de sincronización manual.
- **Filtros avanzados:** texto libre, selector multi-comuna, rango de precio en UF, tipo de entrega, año de entrega, dormitorios, **Bono Pie (%)**, años de **AAGG**, superficie en m², valor de reserva en CLP, inmobiliaria, proyectos **Sin IVA / 2ª transferencia**, disponibilidad de PDF/planos y ordenamiento (incluyendo precio por UF/m²).
- **Consulta de unidades bajo demanda:** permite expandir el stock disponible actualizado de cualquier proyecto del catálogo.

### 4. Evaluador Financiero del Cliente (Crédito Hipotecario Chile)
- **Simulación alineada al simulador de iProppi:** amortización francesa pura (sin seguros adicionales) con selección de plazo (**15, 20, 25, 30 y 35 años**), tasa anual, porcentaje de financiamiento (**80%, 85%, 90%**) y relación dividendo/renta (**25% o 30%**).
- **Evaluación integral por proyecto:** cruza renta líquida, deudas vigentes, ahorro inicial, capacidad de ahorro mensual, meses hasta la entrega y Bono Pie del proyecto para clasificar cada opción (`Calza`, `Ajustado` o `No calza`) con puntaje de 0 a 100.
- **Valor de la UF del día automático:** consulta en vivo `findic.cl` → `boostr.cl` → `mindicador.cl` con caché diaria en zona horaria `America/Santiago`.

### 5. Monitor de Consumo de Capa Gratuita de APIs
- Panel visual con medidores circulares de porcentaje utilizado y gráfico de actividad de los últimos 7 días, persistido en **Cloudflare KV**:
  - **Maps JavaScript API:** 10.000 cargas/mes gratis
  - **Places API (New) — Pro:** 5.000 consultas/mes gratis
  - **Geocoding API:** 10.000 consultas/mes gratis
  - **Gemini API:** ~1.000 solicitudes/día (capa gratuita)

---

## Stack tecnológico

- **Framework:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4
- **Runtime / Despliegue:** [`vinext`](https://github.com/cloudflare/vinext) + Vite 8 + `@cloudflare/vite-plugin` desplegado 100% en **Cloudflare Workers**
- **Persistencia:** **Cloudflare KV** (`APP_KV`) para métricas de uso de APIs y respaldo del catálogo sincronizado
- **Seguridad:** **Cloudflare Access (Zero Trust)** + cabeceras HTTP estrictas + secretos cifrados en Workers
- **Mapas y Datos:** Google Maps JavaScript API, Google Places API (New), Google Geocoding API, OSRM Foot, Google Gemini (`@google/genai`), API de iProppi, `findic.cl` / `boostr.cl` / `mindicador.cl`

---

## Endpoints de la API

| Endpoint | Método | Descripción |
| --- | --- | --- |
| `/api/clients` | `GET` / `POST` / `DELETE` | Gestiona las fichas guardadas de clientes en Cloudflare KV (`APP_KV`). |
| `/api/webhooks/ghl` | `POST` / `GET` | Recibe leads y citas desde Workflows de GoHighLevel (protegido con Cloudflare Access Service Token + `X-Webhook-Secret`), deduplica y crea/actualiza la ficha automáticamente en `APP_KV`. |
| `/api/client-advisor` | `POST` | Evalúa el catálogo + stock real de unidades y genera diagnóstico, mejor departamento exacto, alternativas, plan de acción y WhatsApp con Gemini. |
| `/api/recommend` | `POST` | Filtra proyectos, geocodifica, obtiene POIs + distancias peatonales + stock real y genera el Top 2 con Gemini (o motor local). |
| `/api/projects` | `GET` | Devuelve el catálogo completo sincronizado desde iProppi (`?refresh=1` fuerza actualización y guarda respaldo en KV). |
| `/api/units` | `GET` | Consulta el stock de unidades disponibles para un `projectId` en vivo desde iProppi. |
| `/api/route` | `GET` | Calcula la polilínea y distancia peatonal real por calle entre dos coordenadas usando OSRM Foot. |
| `/api/uf` | `GET` | Entrega el valor de la UF del día en Chile (`?refresh=1` fuerza recarga). |
| `/api/usage` | `GET` / `POST` / `DELETE` | Lee, registra o reinicia el consumo de la capa gratuita de APIs en Cloudflare KV. |

---

## Estructura del proyecto

```text
├── app/
│   ├── api/
│   │   ├── client-advisor/route.ts # Asesoría integral con ficha + notas + stock real + Gemini
│   │   ├── clients/route.ts       # CRUD de fichas de clientes en Cloudflare KV
│   │   ├── webhooks/ghl/route.ts  # Webhook automático desde GoHighLevel (leads y citas)
│   │   ├── projects/route.ts      # Sincronización del catálogo iProppi + KV
│   │   ├── recommend/route.ts     # Motor Top 2 (Gemini + Places + OSRM + stock)
│   │   ├── route/route.ts         # Rutas peatonales OSRM Foot
│   │   ├── uf/route.ts            # UF del día (findic / boostr / mindicador)
│   │   ├── units/route.ts         # Stock de unidades por proyecto
│   │   └── usage/route.ts         # Monitor de consumo de APIs
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                   # Interfaz principal (Ficha Cliente, Asistente Mapa, Catálogo)
├── components/
│   ├── ApiUsageDashboard.tsx      # Gráficos de % de uso de capa gratuita
│   ├── CatalogExplorer.tsx        # Buscador de catálogo + evaluador financiero
│   ├── ClientSheetAdvisor.tsx     # Ficha completa del cliente + informe Gemini IA
│   ├── GoogleRecommendationsMap.tsx # Mapa Google Maps + Metro + Street View + panel lateral
│   └── RecommendationsMap.tsx     # Mapa alternativo con Leaflet
├── data/
│   └── proyectos.json             # Respaldo estático local del catálogo
├── lib/
│   ├── cf-env.ts                  # Acceso a bindings (APP_KV y secretos) vía cloudflare:workers
│   ├── chile-pois.ts              # Índice local de ubicaciones y POIs de Chile
│   ├── client-profile.ts          # Modelo de ficha de cliente, deudas y capacidades hipotecarias
│   ├── financial-evaluator.ts     # Simulador hipotecario y evaluación de pie/dividendo
│   ├── google-maps.ts             # Google Geocoding + Places API (New) Pro
│   ├── iproppi-units.ts           # Cliente de stock de unidades de iProppi
│   ├── projects.ts                # Carga live, normalización, caché KV y geocodificación
│   ├── types.ts                   # Tipos TypeScript compartidos
│   ├── usage-tracker.ts           # Contadores diarios/mensuales en Cloudflare KV
│   └── walking-routes.ts          # Matriz y rutas peatonales OSRM Foot
├── cloudflare.config.ts           # Configuración del Worker, dominio, KV y secretos
├── next.config.ts                 # Cabeceras de seguridad HTTP
├── vite.config.ts                 # Configuración de Vite + vinext + Cloudflare
└── postcss.config.mjs             # Tailwind CSS v4 vía @tailwindcss/postcss
```

---

## Variables de entorno y gestión de claves

Crea un archivo `.env.local` (ignorado por git) con las siguientes variables:

```env
GEMINI_API_KEY=tu_clave_de_gemini
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=tu_clave_publica_para_el_mapa_web
GOOGLE_MAPS_API_KEY=tu_clave_privada_de_servidor_para_places_y_geocoding
```

### Separación recomendada de claves de Google Cloud
1. **`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (Navegador):**
   - Restricción de aplicación: **Websites** → `https://assist.eainfospa.cl/*` *(y `http://localhost:*/*` para desarrollo local)*.
   - Restricción de API: solo **Maps JavaScript API**.
2. **`GOOGLE_MAPS_API_KEY` (Servidor — secreto en Cloudflare Workers):**
   - Restricción de aplicación: **None** *(nunca se expone al navegador; vive cifrada en Cloudflare)*.
   - Restricción de API: solo **Places API (New)** y **Geocoding API**.
3. **`GEMINI_API_KEY` (Servidor — secreto en Cloudflare Workers):**
   - Solo se usa en el backend dentro de `/api/recommend`.

---

## Desarrollo local

```powershell
# Instalar dependencias
npm install

# Desarrollo con Next.js (puerto 3000)
npm run dev

# Desarrollo con vinext / Vite en runtime Cloudflare (puerto 3001)
npm run dev:vinext

# Verificación de tipos TypeScript
npx tsc --noEmit

# Compilación de producción para Cloudflare Workers
npm run build:vinext

# Vista previa local del Worker compilado
npm run start:vinext
```

---

## Despliegue y seguridad en Cloudflare

El proyecto corre íntegramente en **Cloudflare Workers** (`iproppi-asistente`) configurado en `cloudflare.config.ts`:

- **Dominio personalizado:** `assist.eainfospa.cl` (HTTPS gestionado automáticamente por Cloudflare).
- **Sin URLs públicas de bypass:** `workersDev: false` y `previewUrls: false`.
- **Cloudflare Access (Zero Trust):**
  - Aplicación Self-Hosted `Asistente iProppi` protegiendo `assist.eainfospa.cl` (tanto la interfaz como todos los endpoints `/api/*`).
  - Política reutilizable `Solo j.valcarcelbravo (Asistente iProppi)` permitiendo exclusivamente el correo autorizado mediante Google Sign-In o código OTP.
  - Cookies `HttpOnly` + `SameSite=Lax` y sesión de 24 horas.
- **Cabeceras de seguridad HTTP:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **Observabilidad:** logs y trazas habilitados en el dashboard de Cloudflare Workers.

### Comandos para actualizar producción

```powershell
# 1. Iniciar sesión en Cloudflare CLI (solo la primera vez o si expiró la sesión)
npx cf auth login

# 2. Compilar el Worker con vinext
npm run build:vinext

# 3. Desplegar el código compilado
npx cf deploy --prebuilt

# (Opcional) Si actualizaste claves en .env.local, súbelas junto con el despliegue:
npx cf deploy --prebuilt --secrets-file .env.local
```
