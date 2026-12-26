import axios from 'axios';
import { getStoredPetugas } from '../utils/auth';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

let unauthorizedHandler = null;
let csrfTokenMemory = '';

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function setCsrfToken(token) {
  csrfTokenMemory = typeof token === 'string' ? token : '';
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
        config.headers = config.headers || {};
        config.headers['X-CSRF-Token'] = decodeURIComponent(csrfToken);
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
    if (response.data?.csrf_token) {
      setCsrfToken(response.data.csrf_token);
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isLoginRequest = requestUrl.includes('/auth/login');

    if (status === 401 && !isLoginRequest && typeof unauthorizedHandler === 'function') {
      const serverMessage =
        error.response?.data?.message || 'Sesi Anda telah berakhir, silakan masuk kembali.';
      unauthorizedHandler(serverMessage);
    }

    return Promise.reject(error);
  }
);

export default apiClient;
