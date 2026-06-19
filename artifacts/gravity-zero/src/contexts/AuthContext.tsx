import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from 'react';
import { User, AuthStatus, LoginRequest } from '../types/auth.types';
import { authService } from '../services/auth.service';
import { TokenStorage } from '../utils/token.utils';

interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  login: (credentials: LoginRequest) => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (role: string) => boolean;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('idle');

  useEffect(() => {
    const init = async () => {
      setStatus('loading');
      try {
        if (authService.isAuthenticated()) {
          const cachedUser = authService.getCachedUser();
          if (cachedUser) {
            setUser(cachedUser);
            setStatus('authenticated');
          } else {
            const me = await authService.getMe();
            setUser(me);
            TokenStorage.setUser(me);
            setStatus('authenticated');
          }
        } else {
          setStatus('unauthenticated');
        }
      } catch {
        TokenStorage.clearAll();
        setStatus('unauthenticated');
      }
    };
    init();
  }, []);

  const login = useCallback(async (credentials: LoginRequest) => {
    setStatus('loading');
    try {
      const result = await authService.login(credentials);
      setUser(result.user);
      setStatus('authenticated');
    } catch (err) {
      setStatus('unauthenticated');
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  const hasRole = useCallback(
    (role: string): boolean => {
      return user?.userUnits?.some((uu) => uu.role?.name === role) ?? false;
    },
    [user],
  );

  const hasPermission = useCallback(
    (permission: string): boolean => {
      return (
        user?.userUnits?.some((uu) =>
          uu.role?.rolePermissions?.some((rp) => rp.permission?.name === permission),
        ) ?? false
      );
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        isAuthenticated: status === 'authenticated',
        login,
        logout,
        hasRole,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
