import { create } from 'zustand';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: string;
  roleName?: string;
  preferredLanguage?: string;
  mustChangePassword?: boolean;
}

interface AuthState {
  user: User | null;
  permissions: string[];
  accessToken: string | null;
  initialized: boolean;

  login: (
    user: User,
    permissions: string[],
    accessToken: string,
    refreshToken: string,
  ) => void;
  logout: () => void;
  hasPermission: (permission: string) => boolean;
  setAccessToken: (token: string, refreshToken?: string) => void;
  setPermissions: (permissions: string[], role?: string, roleName?: string) => void;
  completeInitialization: () => void;
  restore: (
    user: User,
    permissions: string[],
    accessToken: string,
    refreshToken: string,
  ) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  permissions: [],
  accessToken: null,
  initialized: false,

  login: (user, permissions, accessToken, refreshToken) => {
    sessionStorage.setItem('refreshToken', refreshToken);
    set({
      user,
      permissions: Array.isArray(permissions) ? permissions : [],
      accessToken,
      initialized: true,
    });
  },

  logout: () => {
    sessionStorage.removeItem('refreshToken');
    set({ user: null, permissions: [], accessToken: null, initialized: true });
  },

  hasPermission: (permission: string) => {
    const { permissions, user } = get();

    if (user?.role === 'ADMIN_ALL' || user?.role === 'system_admin')
      return true;
    if (permissions.includes('admin:all') || permissions.includes('*'))
      return true;
    return permissions.includes(permission);
  },

  setAccessToken: (token: string, refreshToken?: string) => {
    if (refreshToken) {
      sessionStorage.setItem('refreshToken', refreshToken);
    }
    set({ accessToken: token });
  },

  setPermissions: (permissions: string[], role?: string, roleName?: string) => {
    set((state) => ({
      permissions: Array.isArray(permissions) ? permissions : [],
      user: state.user
        ? {
            ...state.user,
            role: role ?? state.user.role,
            roleName: roleName ?? state.user.roleName,
          }
        : null,
    }));
  },

  completeInitialization: () => set({ initialized: true }),

  restore: (user, permissions, accessToken, refreshToken) => {
    sessionStorage.setItem('refreshToken', refreshToken);
    set({
      user,
      permissions: Array.isArray(permissions) ? permissions : [],
      accessToken,
      initialized: true,
    });
  },
}));
