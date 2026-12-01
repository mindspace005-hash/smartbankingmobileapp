import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

// App Edition controlled at build time via EXPO_PUBLIC_APP_VARIANT ('demo' | 'live')
// - 'demo' (salesDemo flavor): Offline-ready Sales Executive Demo App (LIVE hidden)
// - 'live' (live flavor): Multi-Sanstha Production CBS App (DEMO hidden)
export type AppVariant = 'demo' | 'live';
export const APP_VARIANT: AppVariant =
  process.env.EXPO_PUBLIC_APP_VARIANT === 'demo' ? 'demo' : 'live';

export const IS_SALES_DEMO_BUILD = APP_VARIANT === 'demo';
export const IS_LIVE_ONLY_BUILD = APP_VARIANT === 'live';

// Sanstha Registry: Define all supported client environments here
export const SANSTHA_REGISTRY = {
  TESTING: {
    id: 'testing',
    code: 'TEST01',
    name: 'SmartBanking Testing Server',
    city: 'Testing / Staging CBS',
    apiUrl: 'https://api.testing.hellomindspace.in',
  },
  BAMBAVADE: {
    id: 'bambavade',
    code: 'BAMB01',
    name: 'Bambavade Urban Co-op Credit Society',
    city: 'बांबवडे, कोल्हापूर',
    apiUrl: 'https://api-bambavadeurban.hellomindspace.in',
  },
  PADVALWADI: {
    id: 'padvalwadi',
    code: 'PADV01',
    name: 'Padvalwadi Urban Co-op Credit Society',
    city: 'पडवळवाडी, कोल्हापूर',
    apiUrl: 'https://api-padvalwadi.hellomindspace.in',
  },
} as const;

export type SansthaKey = keyof typeof SANSTHA_REGISTRY;

export const SANSTHA_OPTIONS: {
  key: SansthaKey;
  id: string;
  code: string;
  name: string;
  city: string;
  apiUrl: string;
}[] = (Object.keys(SANSTHA_REGISTRY) as SansthaKey[]).map((key) => ({
  key,
  ...SANSTHA_REGISTRY[key],
}));

// Default sanstha for Live App (user can switch anytime on Login screen; persisted in AsyncStorage)
export const CURRENT_SANSTHA: SansthaKey = 'TESTING';

const DEFAULT_DEMO_BRAND = 'MindSpace SmartBanking';

let runtimeSansthaKey: SansthaKey = CURRENT_SANSTHA;
let runtimeSansthaName: string = IS_SALES_DEMO_BUILD
  ? DEFAULT_DEMO_BRAND
  : SANSTHA_REGISTRY[CURRENT_SANSTHA].name;
let runtimeApiBaseUrl: string = IS_SALES_DEMO_BUILD
  ? SANSTHA_REGISTRY.TESTING.apiUrl
  : process.env.EXPO_PUBLIC_API_BASE_URL || SANSTHA_REGISTRY[CURRENT_SANSTHA].apiUrl;

export const getDefaultSansthaName = (): string =>
  IS_SALES_DEMO_BUILD ? DEFAULT_DEMO_BRAND : SANSTHA_REGISTRY[runtimeSansthaKey].name;

export const getRuntimeSansthaKey = (): SansthaKey => runtimeSansthaKey;

export const setRuntimeSansthaName = (name?: string) => {
  const cleaned = (name || '').trim();
  runtimeSansthaName = cleaned.length > 0 ? cleaned : getDefaultSansthaName();
};

export const CONFIG = {
  get SANSTHA_NAME(): string {
    return runtimeSansthaName;
  },
  get API_BASE_URL(): string {
    return runtimeApiBaseUrl;
  },
};

// Keep JWT token strictly in memory (persisted encrypted via Keychain, never in plaintext AsyncStorage)
let inMemoryAuthToken = '';
let onUnauthorizedCallback: (() => void) | null = null;
let isHandlingUnauthorized = false;

export const setInMemoryAuthToken = (token: string) => {
  inMemoryAuthToken = token || '';
  if (token) {
    isHandlingUnauthorized = false;
  }
};

export const getInMemoryAuthToken = (): string => inMemoryAuthToken;

export const registerUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorizedCallback = handler;
};

export const apiClient = axios.create({
  baseURL: CONFIG.API_BASE_URL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const setRuntimeSanstha = (key: SansthaKey) => {
  const entry = SANSTHA_REGISTRY[key];
  if (!entry) return;
  runtimeSansthaKey = key;
  runtimeSansthaName = entry.name;
  runtimeApiBaseUrl = entry.apiUrl;
  apiClient.defaults.baseURL = entry.apiUrl;
};

// Request Interceptor: Attach in-memory JWT token and Agent ID if present
apiClient.interceptors.request.use(
  async (config) => {
    try {
      const agentId = await AsyncStorage.getItem('AGENT_ID');
      if (inMemoryAuthToken && config.headers) {
        config.headers.Authorization = `Bearer ${inMemoryAuthToken}`;
      }
      if (agentId && config.headers) {
        config.headers['X-Agent-Id'] = agentId;
      }
    } catch (error) {
      console.error('Error attaching auth headers', error);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle 401 Unauthorized globally and trigger logout
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const reqUrl: string = error?.config?.url || '';
    const lowerUrl = reqUrl.toLowerCase();
    const isLoginCall =
      lowerUrl.includes('/api/auth/login') ||
      lowerUrl.includes('/api/auth/customer/activate-temp-pin');
    if (error.response && error.response.status === 401 && !isLoginCall && inMemoryAuthToken) {
      console.warn('401 Unauthorized - clearing session and returning to login');
      inMemoryAuthToken = '';
      if (onUnauthorizedCallback && !isHandlingUnauthorized) {
        isHandlingUnauthorized = true;
        try {
          onUnauthorizedCallback();
        } catch (e) {
          console.error('Error during unauthorized logout callback', e);
        }
      }
    }
    return Promise.reject(error);
  }
);
