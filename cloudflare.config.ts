import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  accountId: "b9ae32a5ca9f3799bc34a759158ac589",
  worker: defineWorker({
    name: "iproppi-asistente",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-18",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["assist.eainfospa.cl"],
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      APP_KV: bindings.kv({ id: "496bf688cd5443fe955e4711fb1105c4" }),
      GEMINI_API_KEY: bindings.secret(),
      GOOGLE_MAPS_API_KEY: bindings.secret(),
      GHL_WEBHOOK_SECRET: bindings.secret(),
    },
  }),
});
