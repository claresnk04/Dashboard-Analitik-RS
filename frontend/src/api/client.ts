import axios, { type AxiosError } from 'axios';
import { getStoredPetugas } from '../utils/auth';
import type { ApiErrorPayload } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

let unauthorizedHandler: ((message: string) => void) | null = null;
let csrfTokenMemory = '';
let connectionSuccessHandler: (() => void) | null = null;
let connectionFailureHandler: ((reason: 'server' | 'database') => void) | null = null;

export function setUnauthorizedHandler(handler: typeof unauthorizedHandler) {
  unauthorizedHandler = handler;
}

export function setConnectionListeners(listeners: {
  onSuccess?: (() => void) | null;
  onFailure?: ((reason: 'server' | 'database') => void) | null;
}) {
  connectionSuccessHandler = listeners.onSuccess ?? null;
  connectionFailureHandler = listeners.onFailure ?? null;
}

export function setCsrfToken(token: string | null | undefined) {
  csrfTokenMemory = token || '';
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const method = (config.method || 'get').toLowerCase();
    const requestUrl = config.url || '';
    const isMutation = ['post', 'put', 'patch', 'delete'].includes(method);
    const isLoginRequest = requestUrl.includes('/auth/login');
    if (isMutation && !isLoginRequest) {
      const csrfToken = csrfTokenMemory || document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('rs_csrf_token='))
        ?.split('=')
        .slice(1)
        .join('=');
      if (csrfToken) {
        config.headers.set('X-CSRF-Token', decodeURIComponent(csrfToken));
      }
    }

    if (
      isMutation
      && !isLoginRequest
      && config.data
      && typeof config.data === 'object'
      && !(config.data instanceof FormData)
      && !Array.isArray(config.data)
      && !config.data.petugas
    ) {
      const petugasAktif = getStoredPetugas();
      if (petugasAktif) {
        config.data = { ...config.data, petugas: petugasAktif };
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => {
    const requestUrl = response.config?.url || '';
    if (response.data?.csrf_token) {
      setCsrfToken(response.data.csrf_token);
    }
    if (!requestUrl.includes('/health')) {
      connectionSuccessHandler?.();
    }
    return response;
  },
  (error: AxiosError<ApiErrorPayload>) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isLoginRequest = requestUrl.includes('/auth/login');
    const isHealthRequest = requestUrl.includes('/health');
    const isCanceled = axios.isCancel(error) || error.code === 'ERR_CANCELED';

    if (!isHealthRequest && !isCanceled) {
      if (!error.response) {
        connectionFailureHandler?.('server');
      } else if (status && status < 500) {
        connectionSuccessHandler?.();
      }
    }

    if (status === 401 && !isLoginRequest && typeof unauthorizedHandler === 'function') {
      const serverMessage =
        error.response?.data?.message || 'Sesi Anda telah berakhir, silakan masuk kembali.';
      unauthorizedHandler(serverMessage);
    }

    return Promise.reject(error);
  }
);

export default apiClient;
