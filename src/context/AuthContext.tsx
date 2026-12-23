import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setAuthToken } from '../services/api';
import { SiteContent, SystemStatus, User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  siteContent: SiteContent | null;
  systemStatus: SystemStatus | null;
  refreshSession: () => Promise<void>;
  refreshContent: () => Promise<void>;
  applyAuthResponse: (user: User, token: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [siteContent, setSiteContent] = useState<SiteContent | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);

  const refreshContent = useCallback(async () => {
    try {
      const [contentRes, statusRes] = await Promise.all([
        api.get('/public/content'),
        api.get('/auth/status'),
      ]);
      setSiteContent(contentRes.data.content);
      setSystemStatus(statusRes.data);
    } catch {
      // Keep UI resilient during initial boot
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
    } catch {
      setUser(null);
      setAuthToken(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.all([refreshContent(), refreshSession()]);
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshContent, refreshSession]);

  const applyAuthResponse = useCallback((nextUser: User, token: string) => {
    setAuthToken(token);
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, siteContent, systemStatus, refreshSession, refreshContent, applyAuthResponse, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
