import { LoginRequest, LoginResponse, User } from '../types/auth.types';
import { TokenStorage } from '../utils/token.utils';

const BASE_URL = import.meta.env.BASE_URL?.replace(/\/$/, '') || '';
const API_BASE = `${BASE_URL}/api/v1`;

export const authService = {
  async login(credentials: LoginRequest): Promise<LoginResponse> {
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || 'Login failed');
    }

    const result = await response.json();
    const loginData: LoginResponse = result.data || result;

    TokenStorage.setAccessToken(loginData.tokens.accessToken);
    TokenStorage.setRefreshToken(loginData.tokens.refreshToken);
    TokenStorage.setUser(loginData.user);

    return loginData;
  },

  async logout(refreshToken?: string): Promise<void> {
    const accessToken = TokenStorage.getAccessToken();
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ refreshToken: refreshToken || TokenStorage.getRefreshToken() }),
      });
    } finally {
      TokenStorage.clearAll();
    }
  },

  async getMe(): Promise<User> {
    const accessToken = TokenStorage.getAccessToken();
    const response = await fetch(`${API_BASE}/auth/me`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!response.ok) throw new Error('Failed to get user profile');
    const result = await response.json();
    return result.data || result;
  },

  isAuthenticated(): boolean {
    const token = TokenStorage.getAccessToken();
    return !!token && !TokenStorage.isTokenExpired(token);
  },

  getCachedUser(): User | null {
    return TokenStorage.getUser<User>();
  },
};
