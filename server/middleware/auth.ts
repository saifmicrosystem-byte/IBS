import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UserRole } from '../models/schemas.js';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../../src/db/users.ts';

export interface AuthPayload {
  userId: string;
  uid?: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '24h' });
}

export function verifyAuthToken(token: string): AuthPayload | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthPayload;
    if (!decoded || typeof decoded.userId !== 'string' || typeof decoded.role !== 'string') {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

async function resolveBearerToken(token: string): Promise<AuthPayload | null> {
  // 1. Check local signed JWT (used by Admin Passcode and email/password login)
  const jwtPayload = verifyAuthToken(token);
  if (jwtPayload) {
    return jwtPayload;
  }

  // 2. Verify Firebase ID Token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || `${decoded.uid}@firebase.local`).toLowerCase();
    const displayName =
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim()
        : email.split('@')[0] || 'Scholar';
    const pgUser = await getOrCreateUser(decoded.uid, email, { name: displayName });
    return {
      userId: String(pgUser.id),
      uid: pgUser.uid,
      email: pgUser.email,
      name: pgUser.name,
      role: (pgUser.role === 'admin' ? 'admin' : 'student') as UserRole,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = await resolveBearerToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  req.user = payload;
  next();
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const payload = await resolveBearerToken(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
}

export function sanitizeInput<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeInput(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = sanitizeInput(val);
    }
    return clean as T;
  }
  return value;
}
