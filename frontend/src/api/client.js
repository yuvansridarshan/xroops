import { localFallbackApi } from './localFallbackEngine';

const CUSTOM_API_STORAGE_KEY = 'xroops_custom_api_url';
let useStaticFallback = false;

export function getConfiguredApiBase() {
  try {
    const custom = localStorage.getItem(CUSTOM_API_STORAGE_KEY);
    if (custom && custom.trim()) {
      return custom.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return import.meta.env.VITE_API_BASE || '/api';
}

export function setConfiguredApiBase(url) {
  try {
    if (!url || !url.trim()) {
      localStorage.removeItem(CUSTOM_API_STORAGE_KEY);
    } else {
      localStorage.setItem(CUSTOM_API_STORAGE_KEY, url.trim().replace(/\/+$/, ''));
    }
    useStaticFallback = false;
  } catch {
    // ignore
  }
}

function isStaticHosting() {
  return (
    import.meta.env.VITE_GITHUB_PAGES === 'true' ||
    (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io'))
  );
}

async function apiRequest(path, options = {}) {
  const base = getConfiguredApiBase();
  const response = await fetch(`${base}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  let data = null;
  if (contentType.includes('application/json') || text.startsWith('{') || text.startsWith('[')) {
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text };
    }
  } else {
    // GitHub Pages returns HTML 404 for /api/* when no Java backend is attached
    throw new Error(`NON_JSON_RESPONSE_${response.status}`);
  }

  if (!response.ok) {
    const msg = data?.message || data?.error || `Request failed (${response.status})`;
    throw new Error(msg);
  }
  return data;
}

async function withFallback(remoteCall, fallbackCall) {
  if (useStaticFallback) {
    return fallbackCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    // Only engage browser static fallback on GitHub Pages or when API returns non-JSON 404
    const isUnreachable =
      isStaticHosting() &&
      (err?.message?.startsWith('NON_JSON_RESPONSE_') || err?.name === 'TypeError');
    if (isUnreachable) {
      useStaticFallback = true;
      return fallbackCall();
    }
    throw err;
  }
}

export const coachApi = {
  health: () =>
    withFallback(
      async () => {
        const res = await apiRequest('/health');
        return { ...res, mode: 'java' };
      },
      () => localFallbackApi.health()
    ),

  getPlayers: () =>
    withFallback(() => apiRequest('/players'), () => localFallbackApi.getPlayers()),

  createPlayer: (payload) =>
    withFallback(
      () => apiRequest('/players', { method: 'POST', body: JSON.stringify(payload) }),
      () => localFallbackApi.createPlayer(payload)
    ),

  updatePlayer: (id, payload) =>
    withFallback(
      () => apiRequest(`/players/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
      () => localFallbackApi.updatePlayer(id, payload)
    ),

  deletePlayer: (id) =>
    withFallback(
      () => apiRequest(`/players/${id}`, { method: 'DELETE' }),
      () => localFallbackApi.deletePlayer(id)
    ),

  analyzeFootwork: (payload) =>
    withFallback(
      () => apiRequest('/training/footwork/analyze', { method: 'POST', body: JSON.stringify(payload) }),
      () => localFallbackApi.analyzeFootwork(payload)
    ),

  analyzePosture: (payload) =>
    withFallback(
      () => apiRequest('/training/posture/analyze', { method: 'POST', body: JSON.stringify(payload) }),
      () => localFallbackApi.analyzePosture(payload)
    ),

  analyzeReaction: (payload) =>
    withFallback(
      () => apiRequest('/training/reaction/analyze', { method: 'POST', body: JSON.stringify(payload) }),
      () => localFallbackApi.analyzeReaction(payload)
    ),

  analyzeCoverage: (payload) =>
    withFallback(
      () => apiRequest('/training/coverage/analyze', { method: 'POST', body: JSON.stringify(payload) }),
      () => localFallbackApi.analyzeCoverage(payload)
    ),

  analyzeVideo: (payload) =>
    withFallback(
      () => apiRequest('/training/video/analyze', { method: 'POST', body: JSON.stringify(payload) }),
      () => localFallbackApi.analyzeVideo(payload)
    ),

  getSessions: (filters = {}) =>
    withFallback(
      () => {
        const params = new URLSearchParams();
        if (filters.playerId) params.set('playerId', filters.playerId);
        if (filters.trainingType && filters.trainingType !== 'ALL') params.set('trainingType', filters.trainingType);
        if (filters.dataSource && filters.dataSource !== 'ALL') params.set('dataSource', filters.dataSource);
        const qs = params.toString();
        return apiRequest(`/sessions${qs ? `?${qs}` : ''}`);
      },
      () => localFallbackApi.getSessions(filters)
    ),

  getSession: (id) => apiRequest(`/sessions/${id}`),

  deleteSession: (id) =>
    withFallback(
      () => apiRequest(`/sessions/${id}`, { method: 'DELETE' }),
      () => localFallbackApi.deleteSession(id)
    ),

  getDashboard: (filters = {}) =>
    withFallback(
      () => {
        const params = new URLSearchParams();
        if (filters.playerId) params.set('playerId', filters.playerId);
        if (filters.dataSource && filters.dataSource !== 'ALL') params.set('dataSource', filters.dataSource);
        const qs = params.toString();
        return apiRequest(`/dashboard${qs ? `?${qs}` : ''}`);
      },
      () => localFallbackApi.getDashboard(filters)
    ),
};
