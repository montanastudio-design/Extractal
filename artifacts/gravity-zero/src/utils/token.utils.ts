const ACCESS_TOKEN_KEY = 'gz_access_token';
const REFRESH_TOKEN_KEY = 'gz_refresh_token';
const USER_KEY = 'gz_user';

export const TokenStorage = {
  setAccessToken: (token: string) => localStorage.setItem(ACCESS_TOKEN_KEY, token),
  getAccessToken: (): string | null => localStorage.getItem(ACCESS_TOKEN_KEY),
  removeAccessToken: () => localStorage.removeItem(ACCESS_TOKEN_KEY),

  setRefreshToken: (token: string) => localStorage.setItem(REFRESH_TOKEN_KEY, token),
  getRefreshToken: (): string | null => localStorage.getItem(REFRESH_TOKEN_KEY),
  removeRefreshToken: () => localStorage.removeItem(REFRESH_TOKEN_KEY),

  setUser: (user: object) => localStorage.setItem(USER_KEY, JSON.stringify(user)),
  getUser: <T = any>(): T | null => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  removeUser: () => localStorage.removeItem(USER_KEY),

  clearAll: () => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },

  isTokenExpired: (token: string): boolean => {
    try {
      const [, payload] = token.split('.');
      const decoded = JSON.parse(atob(payload));
      return decoded.exp ? decoded.exp * 1000 < Date.now() : false;
    } catch {
      return true;
    }
  },
};
