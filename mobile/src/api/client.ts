import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Activity, AuthResponse, DashboardSummary, Insight, Owner, Pet } from '../types';

const TOKEN_KEY = 'pawmotion.mobile.accessToken';
const OWNER_KEY = 'pawmotion.mobile.owner';
const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL
  ?? (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080');

export function resolveApiUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE_URL}${url.startsWith('/') ? url : `/${url}`}`;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

// N10: o token fica no Keychain/Keystore (expo-secure-store). AsyncStorage so e usado onde o secure store nao existe (web)
// e como origem da migracao unica do token gravado por versoes anteriores.
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function secureAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function getStoredToken(): Promise<string | null> {
  if (!(await secureAvailable())) {
    return AsyncStorage.getItem(TOKEN_KEY);
  }
  const secure = await SecureStore.getItemAsync(TOKEN_KEY, SECURE_OPTIONS);
  if (secure) {
    return secure;
  }
  const legacy = await AsyncStorage.getItem(TOKEN_KEY);
  if (!legacy) {
    return null;
  }
  // Migracao transparente: copia para o secure store e so entao apaga o token em texto puro.
  try {
    await SecureStore.setItemAsync(TOKEN_KEY, legacy, SECURE_OPTIONS);
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // Falha ao migrar: mantem o token legado para nao derrubar a sessao; nova tentativa na proxima leitura.
  }
  return legacy;
}

export async function getStoredOwner(): Promise<Owner | null> {
  const value = await AsyncStorage.getItem(OWNER_KEY);
  if (!value) {
    return null;
  }
  try {
    return JSON.parse(value) as Owner;
  } catch {
    await AsyncStorage.removeItem(OWNER_KEY);
    return null;
  }
}

export async function storeSession(auth: AuthResponse): Promise<void> {
  if (await secureAvailable()) {
    await SecureStore.setItemAsync(TOKEN_KEY, auth.accessToken, SECURE_OPTIONS);
    await AsyncStorage.removeItem(TOKEN_KEY);
  } else {
    await AsyncStorage.setItem(TOKEN_KEY, auth.accessToken);
  }
  await AsyncStorage.setItem(OWNER_KEY, JSON.stringify(auth.owner));
}

export async function clearSession(): Promise<void> {
  if (await secureAvailable()) {
    await SecureStore.deleteItemAsync(TOKEN_KEY, SECURE_OPTIONS);
  }
  await AsyncStorage.removeItem(TOKEN_KEY);
  await AsyncStorage.removeItem(OWNER_KEY);
}

export async function request<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const authToken = token === undefined ? await getStoredToken() : token;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    signal: init.signal ?? AbortSignal.timeout(15_000),
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? '';
    let message = `Request failed with status ${response.status}`;
    if (contentType.includes('application/problem+json') || contentType.includes('application/json')) {
      const body = (await response.json()) as { detail?: string; title?: string };
      message = body.detail ?? body.title ?? message;
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function registerOwner(email: string, password: string, displayName: string): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName }),
  }, null);
}

export function loginOwner(email: string, password: string): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }, null);
}

export function requestPasswordReset(email: string): Promise<{ message: string }> {
  return request<{ message: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  }, null);
}

export function resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
  return request<{ message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  }, null);
}

export function getCurrentOwner(): Promise<Owner> {
  return request<Owner>('/api/me');
}

export function updateProfile(input: {
  displayName?: string;
  bio?: string;
  phone?: string;
  avatarUrl?: string;
}): Promise<Owner> {
  return request<Owner>('/api/me', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function updateMyLocation(latitude: number | null, longitude: number | null): Promise<void> {
  return request<void>('/api/me/location', {
    method: 'PATCH',
    body: JSON.stringify({ latitude, longitude }),
  });
}

export function listPets(): Promise<Pet[]> {
  return request<Pet[]>('/api/pets');
}

export function createPet(input: {
  name: string;
  species: string;
  breed?: string;
  birthDate?: string;
  size: string;
  activityPreference?: string;
  avatarUrl?: string;
  coverUrl?: string;
  bio?: string;
}): Promise<Pet> {
  return request<Pet>('/api/pets', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updatePet(petId: string, input: {
  name: string;
  species: string;
  breed?: string;
  birthDate?: string;
  size: string;
  activityPreference?: string;
  avatarUrl?: string;
  coverUrl?: string;
  bio?: string;
}): Promise<Pet> {
  return request<Pet>(`/api/pets/${petId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function listActivities(): Promise<Activity[]> {
  return request<Activity[]>('/api/activities');
}

export function createActivity(input: {
  petId: string;
  type: string;
  startedAt: string;
  durationSeconds: number;
  distanceMeters?: number;
  notes?: string;
}): Promise<Activity> {
  return request<Activity>('/api/activities', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getDashboardSummary(): Promise<DashboardSummary> {
  return request<DashboardSummary>('/api/dashboard/summary');
}

export function generateInsight(input: { petId?: string; periodDays?: number } = {}): Promise<Insight> {
  return request<Insight>('/api/insights', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}


