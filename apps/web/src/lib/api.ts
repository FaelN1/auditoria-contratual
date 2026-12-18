import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { API_URL, TOKEN_COOKIE } from './config';
import type { User } from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function apiServer<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) redirect('/login');
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...init.headers },
    cache: 'no-store',
  });
  if (res.status === 401) redirect('/login?expired=1');
  if (!res.ok) throw new ApiError(res.status, `${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

export const currentUser = () => apiServer<User>('/auth/me');
