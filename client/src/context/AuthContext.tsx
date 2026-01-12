import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { apiPost } from '../utils/api';

interface User {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    
    if (storedUser && token) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        localStorage.removeItem('user');
        localStorage.removeItem('token');
      }
    }
    setLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    const response = await apiPost<{ token: string; user: User }>('/auth/login', {
      email,
      password,
    });
    
    localStorage.setItem('token', response.token);
    localStorage.setItem('user', JSON.stringify(response.user));
    setUser(response.user);
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        loading,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// Helper para obtener el nombre completo del usuario
export const getUserFullName = (user: User | null): string => {
  if (!user) return 'Usuario';
  return `${user.firstName} ${user.lastName}`.trim();
};

// Helper para obtener las iniciales del usuario
export const getUserInitials = (user: User | null): string => {
  if (!user) return 'U';
  const firstInitial = user.firstName ? user.firstName[0].toUpperCase() : '';
  const lastInitial = user.lastName ? user.lastName[0].toUpperCase() : '';
  return (firstInitial + lastInitial).slice(0, 2) || 'U';
};
