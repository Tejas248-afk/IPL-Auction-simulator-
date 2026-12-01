import axios from 'axios';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 120000 });

api.interceptors.request.use((config) => {
  try { const t = localStorage.getItem('ipl_auction_token'); if (t) config.headers.Authorization = `Bearer ${t}`; } catch { /* ignore */ }
  return config;
});

let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
api.interceptors.response.use((r) => r, async (error) => {
  const cfg = error.config || {};
  // Backend restarting (e.g. `node --watch` after a file change): retry GET requests a few times instead of failing.
  // A 500 with no JSON body comes from the Vite dev proxy when the backend is down (our API always sends { error }).
  const proxyDown = error.response?.status === 500 && !error.response.data?.error;
  const network = !error.response || proxyDown || [502, 503, 504].includes(error.response.status);
  if (network && (cfg.method || 'get').toLowerCase() === 'get' && (cfg.__retries || 0) < 3) {
    cfg.__retries = (cfg.__retries || 0) + 1;
    await sleep(600 * cfg.__retries);
    return api(cfg);
  }
  if (error.response?.status === 401 && !cfg.url?.startsWith('/auth/')) onUnauthorized?.();
  if (!error.response || proxyDown) error.message = 'Cannot reach the server. Is the backend running? (check the [backend] lines in your terminal)';
  return Promise.reject(error);
});

export const errMsg = (e) => e?.response?.data?.error || e?.message || 'Something went wrong';
