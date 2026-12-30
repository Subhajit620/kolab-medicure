import axios from 'axios';

export const AUTH_TOKEN_STORAGE_KEY = 'arogyadisha_auth_token';
export const AUTH_CACHE_STORAGE_KEY = 'arogyadisha_auth_cache';

export function getStoredAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore private-mode storage errors
  }
}

export function clearStoredAuthSession() {
  try {
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    localStorage.removeItem(AUTH_CACHE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

const api = axios.create({
  baseURL: '/api',
  withCredentials: true, // primary httpOnly session cookie
});

// Fallback Bearer header keeps sessions alive if mobile/desktop view switches or WebViews drop cookies.
api.interceptors.request.use((config) => {
  const token = getStoredAuthToken();
  if (token) {
    config.headers = config.headers || {};
    if (!config.headers.Authorization && !config.headers.authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export default api;

export function apiErrorMessage(err, fallback = 'Something went wrong') {
  return err?.response?.data?.error?.message || err?.message || fallback;
}
