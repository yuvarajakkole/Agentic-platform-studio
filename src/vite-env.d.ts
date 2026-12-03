/// <reference types="vite/client" />

declare interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_TMF629_URL?: string;
  readonly VITE_TMF637_URL?: string;
  readonly VITE_TMF641_URL?: string;
  readonly VITE_TMF666_URL?: string;
  readonly VITE_TMF678_URL?: string;
  readonly VITE_FHIR_PATIENT_URL?: string;
  readonly VITE_PERSISTENCE_API_URL?: string;
}

declare interface ImportMeta {
  readonly env: ImportMetaEnv;
}
