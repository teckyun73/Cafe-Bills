import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getSessionSecret } from './env';
import { getRepository } from './store';
import type { PublicUser, User, UserRole } from './types';

export const SESSION_COOKIE_NAME = 'cafe_bills_session';

interface SessionPayload {
  uid: string;
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.uid || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createSessionCookieValue(userId: string): string {
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return signToken({
    uid: userId,
    exp: Date.now() + sevenDaysMs,
  });
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;

  const repo = getRepository();
  const user = await repo.getUserById(payload.uid);
  if (!user) return null;
  const dept = await repo.getDepartmentById(user.department_id);
  return toPublicUser(user, dept?.name ?? '소속 미지정');
}

export function toPublicUser(user: User, departmentName: string): PublicUser {
  return {
    id: user.id,
    department_id: user.department_id,
    department_name: departmentName,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export function hasRole(user: PublicUser, allowed: UserRole[]): boolean {
  return allowed.includes(user.role);
}

export function canAccessDepartment(user: PublicUser, departmentId: string): boolean {
  if (user.role === 'SUPER_ADMIN') return true;
  return user.department_id === departmentId;
}
