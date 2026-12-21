import { createContext, useContext, useState, useEffect, useRef, type ReactNode, useCallback } from 'react';
import { allowGoogleAutoSignIn, disableGoogleAutoSignIn, startGoogleOneTap } from '../lib/googleAuth';
import { api as API } from '../lib/api';
import { clearGuestFeed } from '../lib/guestFeed';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  authProvider?: 'local' | 'google' | 'otp';
  isVerified: boolean;
  wishlist: string[];
  priceAlerts: { productId: string; targetPrice: number }[];
}

export interface AuthConfig {
  googleClientId: string;
  emailConfigured: boolean;
}

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  requestRegistration: (name: string, email: string) => Promise<void>;
  register: (name: string, email: string, password: string, otp: string) => Promise<AuthUser>;
  loginWithGoogleToken: (payload: { accessToken?: string; credential?: string }) => Promise<AuthUser>;
  getAuthConfig: () => Promise<AuthConfig>;
  requestPasswordReset: (email: string) => Promise<string>;
  resetPassword: (email: string, otp: string, newPassword: string) => Promise<AuthUser>;
  sendOTP: (email: string, name?: string) => Promise<{ isNewUser: boolean }>;
  verifyOTP: (email: string, otp: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
  isAuthModalOpen: boolean;
  cancelAutoSignIn: () => void;
  openAuthModal: () => void;
  closeAuthModal: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const oneTap = useRef<AbortController | null>(null);
  const cancelAutoSignIn = useCallback(() => oneTap.current?.abort(), []);

  const applySession = useCallback((userData: AuthUser, token?: string) => {
    cancelAutoSignIn();
    clearGuestFeed();
    if (token) {
      localStorage.setItem('compario_token', token);
      API.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    }
    setUser(userData);
    setIsAuthModalOpen(false);
    return userData;
  }, [cancelAutoSignIn]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await API.post('/auth/login', { email, password });
    return applySession(res.data.user, res.data.token);
  }, [applySession]);

  const requestRegistration = useCallback(async (name: string, email: string) => {
    const res = await API.post('/auth/register/request', { name, email }, {
      validateStatus: status => status === 404 || (status >= 200 && status < 300),
    });
    if (res.status !== 202 || res.data?.verificationRequired !== true) {
      throw new Error(import.meta.env.DEV
        ? 'The signup API needs an update. Restart the backend with npm run server and try again.'
        : 'The signup service is updating. Please try again shortly.');
    }
  }, []);

  const register = useCallback(async (name: string, email: string, password: string, otp: string) => {
    const res = await API.post('/auth/register/verify', { name, email, password, otp });
    return applySession(res.data.user, res.data.token);
  }, [applySession]);

  const loginWithGoogleToken = useCallback(
    async (payload: { accessToken?: string; credential?: string }, signal?: AbortSignal) => {
      const res = await API.post('/auth/google', payload, { signal });
      signal?.throwIfAborted();
      if (!signal) allowGoogleAutoSignIn();
      return applySession(res.data.user, res.data.token);
    },
    [applySession]
  );

  const getAuthConfig = useCallback(async () => {
    const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
    try {
      const res = await API.get<AuthConfig>('/auth/config');
      return {
        googleClientId: envClientId || res.data.googleClientId || '',
        emailConfigured: Boolean(res.data.emailConfigured),
      };
    } catch (err) {
      if (envClientId) {
        return { googleClientId: envClientId, emailConfigured: false };
      }
      throw err;
    }
  }, []);

  useEffect(() => {
    const restore = new AbortController();
    const attempt = new AbortController();
    oneTap.current = attempt;
    const token = localStorage.getItem('compario_token');
    if (token) API.defaults.headers.common.Authorization = `Bearer ${token}`;

    API.get('/auth/me', { signal: restore.signal })
      .then(res => {
        if (!restore.signal.aborted) {
          clearGuestFeed();
          setUser(res.data.user);
        }
      })
      .catch(err => {
        // A network outage or sleeping API isn't evidence that the session expired.
        if (restore.signal.aborted || err.response?.status !== 401) return;
        localStorage.removeItem('compario_token');
        delete API.defaults.headers.common.Authorization;
        void startGoogleOneTap(
          getAuthConfig,
          credential => loginWithGoogleToken({ credential }, attempt.signal),
          attempt.signal,
        ).catch(() => { /* Google may be blocked by browser privacy settings. */ });
      })
      .finally(() => {
        if (!restore.signal.aborted) setLoading(false);
      });

    return () => {
      restore.abort();
      attempt.abort();
    };
  }, [getAuthConfig, loginWithGoogleToken]);

  const requestPasswordReset = useCallback(async (email: string) => {
    const res = await API.post('/auth/forgot-password', { email });
    return res.data.message || 'Verification code sent.';
  }, []);

  const resetPassword = useCallback(
    async (email: string, otp: string, newPassword: string) => {
      const res = await API.post('/auth/reset-password', { email, otp, newPassword });
      return applySession(res.data.user, res.data.token);
    },
    [applySession]
  );

  const sendOTP = useCallback(async (email: string, name?: string) => {
    const res = await API.post('/auth/send-otp', { email, name });
    return { isNewUser: res.data.isNewUser };
  }, []);

  const verifyOTP = useCallback(
    async (email: string, otp: string, name?: string) => {
      const res = await API.post('/auth/verify-otp', { email, otp, name });
      applySession(res.data.user, res.data.token);
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    cancelAutoSignIn();
    disableGoogleAutoSignIn();
    await API.post('/auth/logout').catch(() => { });
    clearGuestFeed();
    localStorage.removeItem('compario_token');
    delete API.defaults.headers.common['Authorization'];
    setUser(null);
  }, [cancelAutoSignIn]);

  const openAuthModal = useCallback(() => {
    cancelAutoSignIn();
    setIsAuthModalOpen(true);
  }, [cancelAutoSignIn]);
  const closeAuthModal = useCallback(() => setIsAuthModalOpen(false), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        requestRegistration,
        register,
        loginWithGoogleToken,
        getAuthConfig,
        requestPasswordReset,
        resetPassword,
        sendOTP,
        verifyOTP,
        logout,
        isAuthModalOpen,
        cancelAutoSignIn,
        openAuthModal,
        closeAuthModal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
