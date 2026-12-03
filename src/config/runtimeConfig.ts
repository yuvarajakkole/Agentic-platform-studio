export type RuntimeAppConfig = {
  VITE_API_BASE_URL?: string;
  VITE_TMF629_URL?: string;
  VITE_TMF637_URL?: string;
  VITE_TMF641_URL?: string;
  VITE_TMF666_URL?: string;
  VITE_TMF678_URL?: string;
  VITE_FHIR_PATIENT_URL?: string;
  VITE_PERSISTENCE_API_URL?: string;
  VITE_TELCO_MCP_SERVER_URL?: string;
};

declare global {
  interface Window {
    __APP_CONFIG__?: RuntimeAppConfig;
  }
}

const runtimeConfig: RuntimeAppConfig =
  typeof window !== 'undefined' && window.__APP_CONFIG__ ? window.__APP_CONFIG__ : {};

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');
const trimLeadingSlash = (value: string) => value.replace(/^\/+/, '');

const getConfigValue = (key: keyof RuntimeAppConfig, fallback: string) => {
  const runtimeValue = runtimeConfig[key];
  const buildValue = import.meta.env[key] as string | undefined;
  const value = runtimeValue || buildValue || fallback;
  return value.trim();
};

export const API_BASE_URL = trimTrailingSlash(getConfigValue('VITE_API_BASE_URL', ''));
export const PERSISTENCE_API_URL = trimTrailingSlash(getConfigValue('VITE_PERSISTENCE_API_URL', '/api/persistence'));
export const TELCO_MCP_SERVER_URL = getConfigValue('VITE_TELCO_MCP_SERVER_URL', 'http://localhost:8002/sse');

export const TMF_ENDPOINTS = {
  customerManagement: getConfigValue('VITE_TMF629_URL', 'https://api.tmforum.org/tmf-api/customerManagement/v4'),
  productInventory: getConfigValue('VITE_TMF637_URL', 'https://api.tmforum.org/tmf-api/productInventory/v4'),
  serviceOrdering: getConfigValue('VITE_TMF641_URL', 'https://api.tmforum.org/tmf-api/serviceOrdering/v4'),
  accountManagement: getConfigValue('VITE_TMF666_URL', 'https://api.tmforum.org/tmf-api/accountManagement/v4'),
  customerBill: getConfigValue('VITE_TMF678_URL', 'https://api.tmforum.org/tmf-api/customerBillManagement/v4'),
} as const;

export const FHIR_ENDPOINTS = {
  patient: getConfigValue('VITE_FHIR_PATIENT_URL', 'https://fhir.api/Patient'),
} as const;

const ABSOLUTE_PROTOCOL_REGEX = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

export const withApiBase = (path: string) => {
  if (!path) return path;
  if (ABSOLUTE_PROTOCOL_REGEX.test(path) || path.startsWith('mcp://')) return path;
  if (!API_BASE_URL) return path;
  return `${API_BASE_URL}/${trimLeadingSlash(path)}`;
};

export const withPersistenceApi = (path: string) => {
  const cleanedPath = trimLeadingSlash(path);
  if (!PERSISTENCE_API_URL) return `/${cleanedPath}`;
  if (ABSOLUTE_PROTOCOL_REGEX.test(PERSISTENCE_API_URL)) {
    return `${PERSISTENCE_API_URL}/${cleanedPath}`;
  }
  return `/${trimLeadingSlash(PERSISTENCE_API_URL)}/${cleanedPath}`;
};
