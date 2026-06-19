export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  userUnits?: UserUnit[];
}

export interface UserUnit {
  id: string;
  unitId: string;
  roleId: string;
  isDefault: boolean;
  role: Role;
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  rolePermissions?: RolePermission[];
}

export interface RolePermission {
  permission: Permission;
}

export interface Permission {
  id: string;
  name: string;
  resource: string;
  action: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: User;
  tokens: Tokens;
}

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';
