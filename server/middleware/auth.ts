import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import {
  ALL_ADMIN_PERMISSIONS,
  sanitizeAdminPermissions,
  type AdminPermissionKey,
} from '../config/adminPermissions.js';
import { UserRole } from '../models/schemas.js';
import { adminAuth } from '../lib/firebase-admin.ts';
import { pgDb } from '../../src/db/index.ts';
import { subAdmins } from '../../src/db/schema.ts';
import { getOrCreateUser } from '../../src/db/users.ts';

export interface AuthPayload {
  userId: string;
  uid?: string;
  email: string;
  name: string;
  role: UserRole;
  adminType?: 'super_admin' | 'sub_admin';
  subAdminId?: number;
  adminPermissions?: AdminPermissionKey[];
  adminRoleLabel?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

export function signAuthToken(
  payload: AuthPayload,
  expiresIn: jwt.SignOptions['expiresIn'] = '30d'
): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn });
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
  // 1. Check local signed JWT (used by Admin Passcode, Sub-Admin login, and email/password login)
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

export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }

  if (req.user.adminType === 'sub_admin') {
    const subId = req.user.subAdminId;
    if (!subId || !Number.isInteger(subId)) {
      res.status(403).json({ error: 'Invalid Sub-Admin session' });
      return;
    }
    try {
      const rows = await pgDb
        .select()
        .from(subAdmins)
        .where(eq(subAdmins.id, subId))
        .limit(1);
      const row = rows[0];
      if (!row || !row.isActive) {
        res.status(403).json({ error: 'Your Sub-Admin account has been paused or removed by Super Admin' });
        return;
      }
      req.user.adminPermissions = sanitizeAdminPermissions(row.permissions);
      req.user.adminRoleLabel = row.roleLabel;
      req.user.name = row.name;
      next();
      return;
    } catch {
      res.status(500).json({ error: 'Failed to verify Sub-Admin permissions' });
      return;
    }
  }

  req.user.adminType = 'super_admin';
  req.user.adminPermissions = ALL_ADMIN_PERMISSIONS;
  req.user.adminRoleLabel = 'Super Admin';
  next();
}

export function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  if (req.user.adminType !== 'super_admin') {
    res.status(403).json({ error: 'Only Super Admin can manage Sub-Admins' });
    return;
  }
  next();
}

export function requirePermission(...allowed: AdminPermissionKey[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || req.user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required' });
      return;
    }
    if (req.user.adminType === 'super_admin') {
      next();
      return;
    }
    const granted = req.user.adminPermissions || [];
    if (allowed.some((perm) => granted.includes(perm))) {
      next();
      return;
    }
    res.status(403).json({ error: 'Access denied: your Sub-Admin role does not include this permission' });
  };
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
