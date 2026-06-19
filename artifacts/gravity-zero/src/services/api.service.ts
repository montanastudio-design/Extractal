import { TokenStorage } from '../utils/token.utils';

const BASE_URL = import.meta.env.BASE_URL?.replace(/\/$/, '') || '';
const API_BASE = `${BASE_URL}/api/v1`;

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const accessToken = TokenStorage.getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      const newToken = TokenStorage.getAccessToken();
      headers['Authorization'] = `Bearer ${newToken}`;
      const retryResponse = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });
      if (!retryResponse.ok) throw new ApiError(retryResponse);
      return retryResponse.json();
    } else {
      TokenStorage.clearAll();
      window.location.href = `${BASE_URL}/auth/login`;
      throw new Error('Session expired');
    }
  }

  if (!response.ok) throw new ApiError(response);
  if (response.status === 204) return undefined as T;
  return response.json();
}

async function tryRefreshToken(): Promise<boolean> {
  try {
    const refreshToken = TokenStorage.getRefreshToken();
    if (!refreshToken) return false;
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return false;
    const result = await response.json();
    const tokens = result.data || result;
    TokenStorage.setAccessToken(tokens.accessToken);
    TokenStorage.setRefreshToken(tokens.refreshToken);
    return true;
  } catch {
    return false;
  }
}

class ApiError extends Error {
  status: number;
  constructor(response: Response) {
    super(`API Error: ${response.status} ${response.statusText}`);
    this.status = response.status;
  }
}

export const apiService = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: 'GET' }),
  post: <T>(endpoint: string, data?: object) =>
    request<T>(endpoint, { method: 'POST', body: JSON.stringify(data) }),
  patch: <T>(endpoint: string, data: object) =>
    request<T>(endpoint, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: 'DELETE' }),
};
