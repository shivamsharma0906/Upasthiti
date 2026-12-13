import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Role, UserRecord } from '../../server/src/types';
import {
  ApiError,
  UNAUTHORIZED_EVENT,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  getErrorMessage,
} from '@/lib/api';

export type UserRole = Role;

export type User = Omit<UserRecord, 'passwordHash'>;

export const isStudentProfileComplete = (user: User | null | undefined): boolean => {
  if (!user || user.role !== 'student') return true;
  return Boolean(
    user.rollNumber?.trim() &&
      user.department?.trim() &&
      user.program?.trim() &&
      user.year?.trim() &&
      user.semester?.trim() &&
      user.section?.trim() &&
      user.academicSession?.trim()
  );
};

export interface LoginResult {
  success: boolean;
  error?: string;
  isOfflineFallback?: boolean;
}

export interface SignupResult {
  success: boolean;
  error?: string;
}

export interface UpdateProfileResult {
  success: boolean;
  error?: string;
}

export interface OtpResult {
  success: boolean;
  error?: string;
  code?: string;
}

const ENABLE_DEV_OFFLINE_DEMO =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true';

export const DEMO_ACCOUNTS: Record<string, { pass: string; user: User }> = {
  'aarav.mukherjee24@students.ait.example': {
    pass: 'student123',
    user: {
      id: 'student-aarav-id',
      name: 'Aarav Mukherjee',
      email: 'aarav.mukherjee24@students.ait.example',
      role: 'student',
      avatar: '',
      rollNumber: 'AIT-2024-AIML-001',
      department: 'Computer Science and Engineering (AI & ML)',
      program: 'B.Tech',
      year: '3rd Year',
      semester: '5th Semester',
      section: 'Section A',
      academicSession: '2026-2027',
    },
  },
  'ananya.sen@faculty.ait.example': {
    pass: 'teacher123',
    user: {
      id: 'faculty-ananya-id',
      name: 'Dr. Ananya Sen',
      email: 'ananya.sen@faculty.ait.example',
      role: 'teacher',
      employeeId: 'AIT-FAC-001',
      department: 'Computer Science and Engineering (AI & ML)',
      designation: 'Associate Professor',
      program: 'B.Tech',
      academicSession: '2026-2027',
      joiningDate: '2019-07-15',
    },
  },
  'sayan.bhattacharya@admin.ait.example': {
    pass: 'admin123',
    user: {
      id: 'admin-sayan-id',
      name: 'Dr. Sayan Bhattacharya',
      email: 'sayan.bhattacharya@admin.ait.example',
      role: 'admin',
      employeeId: 'AIT-ADM-001',
      designation: 'Academic Administrator',
    },
  },
};

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<LoginResult>;
  sendOtp: (contact: string) => Promise<OtpResult>;
  verifyOtp: (contact: string, code: string) => Promise<LoginResult>;
  signup: (
    name: string,
    email: string,
    password: string,
    role: Role,
    extra?: { personalEmail?: string; phone?: string; avatar?: string }
  ) => Promise<SignupResult>;
  updateProfile: (profileData: Partial<User>) => Promise<UpdateProfileResult>;
  updateFacultyProfile: (profileData: {
    name?: string;
    personalEmail?: string;
    phone?: string;
    avatar?: string;
  }) => Promise<UpdateProfileResult>;
  refreshFacultyProfile: () => Promise<User | null>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  isLoading: boolean;
  isOfflineMode: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOfflineMode, setIsOfflineMode] = useState(false);

  const logout = useCallback(() => {
    setUser(null);
    setIsOfflineMode(false);
    localStorage.removeItem('ems_user');
    localStorage.removeItem('ems_token');
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [logout]);

  useEffect(() => {
    const controller = new AbortController();

    async function hydrateAuth() {
      const storedUser = localStorage.getItem('ems_user');
      const token = localStorage.getItem('ems_token');

      if (!storedUser || !token) {
        setIsLoading(false);
        return;
      }

      if (token.startsWith('mock-token') && !ENABLE_DEV_OFFLINE_DEMO) {
        logout();
        setIsLoading(false);
        return;
      }

      try {
        const parsedUser = JSON.parse(storedUser) as User;
        setUser(parsedUser);

        if (token.startsWith('mock-token')) {
          setIsOfflineMode(true);
          setIsLoading(false);
          return;
        }

        // Unblock initial render immediately with cached verified user while validating token in background
        setIsLoading(false);

        // Verify token validity and hydrate fresh server profile
        const data = await apiGet<{ user?: User }>('/auth/me', {
          signal: controller.signal,
          emitUnauthorizedEvent: false,
          timeoutMs: 5000,
        });

        if (data?.user) {
          localStorage.setItem('ems_user', JSON.stringify(data.user));
          setUser(data.user);
          setIsOfflineMode(false);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof ApiError && err.isUnauthorized) {
          logout();
        } else if (err instanceof ApiError && err.isNetworkError) {
          // Keep cached state momentarily while backend is unreachable
          setIsOfflineMode(false);
        } else {
          logout();
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void hydrateAuth();
    return () => {
      controller.abort();
    };
  }, [logout]);

  const findDemoUser = (identifier: string): { pass: string; user: User } | null => {
    if (!ENABLE_DEV_OFFLINE_DEMO) return null;
    const query = identifier.trim().toLowerCase();
    for (const [key, demo] of Object.entries(DEMO_ACCOUNTS)) {
      if (
        key.toLowerCase() === query ||
        demo.user.email.toLowerCase() === query ||
        demo.user.personalEmail?.toLowerCase() === query ||
        demo.user.rollNumber?.toLowerCase() === query ||
        demo.user.phone?.trim() === identifier.trim()
      ) {
        return demo;
      }
    }
    return null;
  };

  const login = async (identifier: string, password: string): Promise<LoginResult> => {
    setIsLoading(true);
    const trimmedId = identifier.trim();

    try {
      const data = await apiPost<{ token: string; user: User }>(
        '/auth/login',
        { email: trimmedId, password },
        { skipAuth: true, emitUnauthorizedEvent: false }
      );

      localStorage.setItem('ems_token', data.token);
      localStorage.setItem('ems_user', JSON.stringify(data.user));
      setUser(data.user);
      setIsOfflineMode(false);
      return { success: true };
    } catch (err) {
      if (err instanceof ApiError && !err.isNetworkError) {
        return {
          success: false,
          error: err.message || 'Invalid credentials. Please verify your details.',
        };
      }

      // Offline demo fallback ONLY in local development when backend is unreachable
      if (ENABLE_DEV_OFFLINE_DEMO) {
        const demo = findDemoUser(trimmedId);
        if (demo && demo.pass === password) {
          const fallbackToken = `mock-token-${demo.user.id}-${Date.now()}`;
          localStorage.setItem('ems_token', fallbackToken);
          localStorage.setItem('ems_user', JSON.stringify(demo.user));
          setUser(demo.user);
          setIsOfflineMode(true);
          return { success: true, isOfflineFallback: true };
        }
      }

      return {
        success: false,
        error: getErrorMessage(err, 'Unable to connect to authentication server.'),
      };
    } finally {
      setIsLoading(false);
    }
  };

  const sendOtp = async (contact: string): Promise<OtpResult> => {
    const trimmed = contact.trim();
    if (!trimmed) {
      return { success: false, error: 'Mobile number or email is required.' };
    }

    try {
      const data = await apiPost<{ ok: boolean; code?: string }>(
        '/auth/otp/send',
        { contact: trimmed },
        { skipAuth: true, emitUnauthorizedEvent: false }
      );
      return { success: true, code: data.code };
    } catch (err) {
      if (err instanceof ApiError && !err.isNetworkError) {
        return { success: false, error: err.message || 'Failed to send OTP.' };
      }

      if (ENABLE_DEV_OFFLINE_DEMO) {
        const demo = findDemoUser(trimmed);
        if (demo) {
          return { success: true, code: '123456' };
        }
      }

      return {
        success: false,
        error: getErrorMessage(err, 'Unable to reach OTP service.'),
      };
    }
  };

  const verifyOtp = async (contact: string, code: string): Promise<LoginResult> => {
    setIsLoading(true);
    const trimmedContact = contact.trim();
    const trimmedCode = code.trim();

    try {
      const data = await apiPost<{ token: string; user: User }>(
        '/auth/otp/verify',
        { contact: trimmedContact, code: trimmedCode },
        { skipAuth: true, emitUnauthorizedEvent: false }
      );

      localStorage.setItem('ems_token', data.token);
      localStorage.setItem('ems_user', JSON.stringify(data.user));
      setUser(data.user);
      setIsOfflineMode(false);
      return { success: true };
    } catch (err) {
      if (err instanceof ApiError && !err.isNetworkError) {
        return { success: false, error: err.message || 'Invalid or expired OTP code.' };
      }

      if (ENABLE_DEV_OFFLINE_DEMO) {
        const demo = findDemoUser(trimmedContact);
        if (demo && trimmedCode === '123456') {
          const fallbackToken = `mock-token-${demo.user.id}-${Date.now()}`;
          localStorage.setItem('ems_token', fallbackToken);
          localStorage.setItem('ems_user', JSON.stringify(demo.user));
          setUser(demo.user);
          setIsOfflineMode(true);
          return { success: true, isOfflineFallback: true };
        }
      }

      return {
        success: false,
        error: getErrorMessage(err, 'Failed to verify OTP code.'),
      };
    } finally {
      setIsLoading(false);
    }
  };

  const signup = async (
    name: string,
    email: string,
    password: string,
    role: Role,
    extra?: { personalEmail?: string; phone?: string; avatar?: string }
  ): Promise<SignupResult> => {
    setIsLoading(true);
    try {
      const data = await apiPost<{ token: string; user: User }>(
        '/auth/signup',
        {
          name: name.trim(),
          email: email.toLowerCase().trim(),
          password,
          role,
          ...extra,
        },
        { skipAuth: true, emitUnauthorizedEvent: false }
      );

      localStorage.setItem('ems_token', data.token);
      localStorage.setItem('ems_user', JSON.stringify(data.user));
      setUser(data.user);
      setIsOfflineMode(false);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, 'Registration failed. Please verify your details.'),
      };
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (profileData: Partial<User>): Promise<UpdateProfileResult> => {
    setIsLoading(true);
    try {
      const token = localStorage.getItem('ems_token');
      if (!token) {
        logout();
        return { success: false, error: 'Session expired. Please log in again.' };
      }

      if ((isOfflineMode || token.startsWith('mock-token')) && ENABLE_DEV_OFFLINE_DEMO) {
        const updated = { ...(user || {}), ...profileData } as User;
        localStorage.setItem('ems_user', JSON.stringify(updated));
        setUser(updated);
        return { success: true };
      }

      const data = await apiPut<{ user: User }>('/auth/profile', profileData);
      localStorage.setItem('ems_user', JSON.stringify(data.user));
      setUser(data.user);
      return { success: true };
    } catch (err) {
      if (err instanceof ApiError && err.isUnauthorized) {
        logout();
        return { success: false, error: 'Session expired. Please sign in again.' };
      }
      return {
        success: false,
        error: getErrorMessage(err, 'Failed to update profile on server.'),
      };
    } finally {
      setIsLoading(false);
    }
  };

  const refreshFacultyProfile = async (): Promise<User | null> => {
    try {
      const token = localStorage.getItem('ems_token');
      if (!token || token.startsWith('mock-token')) {
        return user;
      }
      const data = await apiGet<{ faculty?: User }>('/faculty/me');
      if (data?.faculty) {
        localStorage.setItem('ems_user', JSON.stringify(data.faculty));
        setUser(data.faculty);
        return data.faculty;
      }
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.isUnauthorized) {
        logout();
        return null;
      }
      return user;
    }
  };

  const updateFacultyProfile = async (profileData: {
    name?: string;
    personalEmail?: string;
    phone?: string;
    avatar?: string;
  }): Promise<UpdateProfileResult> => {
    setIsLoading(true);
    try {
      const token = localStorage.getItem('ems_token');
      if (!token) {
        logout();
        return { success: false, error: 'Session expired. Please log in again.' };
      }

      if ((isOfflineMode || token.startsWith('mock-token')) && ENABLE_DEV_OFFLINE_DEMO) {
        const updated = { ...(user || {}), ...profileData } as User;
        localStorage.setItem('ems_user', JSON.stringify(updated));
        setUser(updated);
        return { success: true };
      }

      const data = await apiPatch<{ faculty: User }>('/faculty/me', profileData);
      localStorage.setItem('ems_user', JSON.stringify(data.faculty));
      setUser(data.faculty);
      return { success: true };
    } catch (err) {
      if (err instanceof ApiError && err.isUnauthorized) {
        logout();
        return { success: false, error: 'Session expired. Please sign in again.' };
      }
      return {
        success: false,
        error: getErrorMessage(err, 'Failed to update faculty profile on server.'),
      };
    } finally {
      setIsLoading(false);
    }
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const token = localStorage.getItem('ems_token');
      if (!token) {
        logout();
        return { success: false, error: 'Session expired. Please log in again.' };
      }

      if ((isOfflineMode || token.startsWith('mock-token')) && ENABLE_DEV_OFFLINE_DEMO) {
        return { success: true };
      }

      await apiPut('/auth/change-password', { currentPassword, newPassword });
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, 'Failed to update password.'),
      };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        sendOtp,
        verifyOtp,
        signup,
        updateProfile,
        updateFacultyProfile,
        refreshFacultyProfile,
        changePassword,
        logout,
        isLoading,
        isOfflineMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
