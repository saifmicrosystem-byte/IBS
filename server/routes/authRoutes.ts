import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, normalizePhoneNumber } from '../repositories/dataStore.js';
import { env } from '../config/env.js';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../../src/db/users.ts';
import { bindReferralByCode, getUserReferralAccess } from '../services/referralService.js';
import {
  ALL_ADMIN_PERMISSIONS,
  sanitizeAdminPermissions,
  type AdminPermissionKey,
} from '../config/adminPermissions.js';
import {
  AuthenticatedRequest,
  requireAuth,
  sanitizeInput,
  signAuthToken,
} from '../middleware/auth.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  state: z.string().trim().min(2, 'Please select your state').max(80),
  phone: z.string().trim().min(10, 'Valid 10-digit mobile number required').max(20),
  email: z.string().trim().email('Valid email address required').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  institution: z.string().trim().max(100).optional(),
  referralCode: z.string().trim().max(24).optional(),
});

const loginSchema = z
  .object({
    identifier: z.string().trim().min(3, 'Enter your email or mobile number').max(120).optional(),
    email: z.string().trim().max(120).optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine((data) => Boolean((data.identifier || data.email || '').trim()), {
    message: 'Email or mobile number is required',
    path: ['identifier'],
  });

const firebaseSyncSchema = z.object({
  state: z.string().trim().max(80).optional(),
  institution: z.string().trim().max(100).optional(),
  referralCode: z.string().trim().max(24).optional(),
});

const adminClaimSchema = z.object({
  adminEmail: z.string().trim().email('Valid admin email required').max(120),
  passcode: z.string().min(6, 'Admin passcode must be at least 6 characters').max(100),
});

const adminLoginSchema = z.object({
  passcode: z.string().min(1, 'Admin passcode is required'),
  adminEmail: z.string().trim().email('Enter a valid email address').optional(),
  loginMode: z.enum(['super_admin', 'sub_admin']).optional(),
});

function serializeUser(u: {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  state?: string;
  institution?: string;
  xp: number;
  streakDays: number;
  referralCode?: string;
  referralUnlocked?: boolean;
  accountTier?: 'none' | 'student' | 'associate';
  walletBalancePaise?: number;
  bonusBalancePaise?: number;
  checkinDaysCount?: number;
  lastCheckinDateIst?: string;
  currentRankTitle?: string;
  isPromoter?: boolean;
  adminType?: 'super_admin' | 'sub_admin';
  adminPermissions?: AdminPermissionKey[];
  adminRoleLabel?: string;
}) {
  const referralUnlocked = Boolean(u.referralUnlocked);
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    role: u.role,
    state: u.state || '',
    institution: u.institution || u.state || '',
    xp: u.xp,
    streakDays: u.streakDays,
    referralUnlocked,
    accountTier: u.accountTier || 'none',
    referralCode: referralUnlocked ? u.referralCode || '' : '',
    walletBalanceInr: Number((((u.walletBalancePaise ?? 0) as number) / 100).toFixed(2)),
    bonusBalanceInr: Number((((u.bonusBalancePaise ?? 0) as number) / 100).toFixed(2)),
    checkinDaysCount: u.checkinDaysCount ?? 0,
    lastCheckinDateIst: u.lastCheckinDateIst || '',
    currentRankTitle: u.currentRankTitle || 'Member',
    isPromoter: Boolean(u.isPromoter),
    ...(u.adminType ? { adminType: u.adminType } : {}),
    ...(u.adminPermissions ? { adminPermissions: u.adminPermissions } : {}),
    ...(u.adminRoleLabel ? { adminRoleLabel: u.adminRoleLabel } : {}),
  };
}

// Google Sign-In via Firebase Auth ID Token -> synced to Cloud SQL PostgreSQL
router.post('/firebase', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing Firebase ID token' });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const body = sanitizeInput(req.body || {});
    const parsed = firebaseSyncSchema.safeParse(body);
    const extra = parsed.success ? parsed.data : {};

    const email = (decoded.email || `${decoded.uid}@firebase.local`).toLowerCase();
    const displayName =
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim()
        : email.split('@')[0] || 'Scholar';

    const pgUser = await getOrCreateUser(decoded.uid, email, {
      name: displayName,
      state: extra.state,
      institution: extra.institution,
    });

    if (extra.referralCode && !pgUser.referredByUserId) {
      await bindReferralByCode(pgUser.id, extra.referralCode).catch(() => undefined);
    }
    const [referralAccess, isPromoter] = await Promise.all([
      getUserReferralAccess(String(pgUser.id)),
      db.promoters.isUserPromoter(String(pgUser.id)),
    ]);

    const token = signAuthToken(
      {
        userId: String(pgUser.id),
        uid: pgUser.uid,
        email: pgUser.email,
        name: pgUser.name,
        role: (pgUser.role === 'admin' ? 'admin' : 'student') as 'student' | 'admin',
      },
      '30d'
    );

    res.json({
      token,
      user: serializeUser({
        _id: String(pgUser.id),
        name: pgUser.name,
        email: pgUser.email,
        phone: pgUser.phone || '',
        role: pgUser.role,
        state: pgUser.state,
        institution: pgUser.institution,
        xp: pgUser.xp,
        streakDays: pgUser.streakDays,
        referralUnlocked: referralAccess.unlocked,
        accountTier: referralAccess.accountTier,
        referralCode: referralAccess.referralCode,
        walletBalancePaise: pgUser.walletBalancePaise,
        bonusBalancePaise: pgUser.bonusBalancePaise,
        checkinDaysCount: pgUser.checkinDaysCount,
        lastCheckinDateIst: pgUser.lastCheckinDateIst,
        currentRankTitle: pgUser.currentRankTitle,
        isPromoter,
      }),
    });
  } catch (error) {
    console.error('Firebase token verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid Google sign-in token' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const normalizedPhone = normalizePhoneNumber(parsed.data.phone);
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
      return;
    }

    const existing = await db.users.findByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const existingPhone = await db.users.findByPhone(normalizedPhone);
    if (existingPhone) {
      res.status(409).json({ error: 'An account with this mobile number already exists' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const user = await db.users.create({
      name: parsed.data.name,
      email,
      phone: normalizedPhone,
      passwordHash,
      role: 'student',
      state: parsed.data.state,
      institution: parsed.data.institution?.trim() || parsed.data.state,
      xp: 100,
      streakDays: 1,
    });

    if (parsed.data.referralCode) {
      await bindReferralByCode(Number(user._id), parsed.data.referralCode).catch(() => undefined);
    }
    const [referralAccess, isPromoter] = await Promise.all([
      getUserReferralAccess(user._id),
      db.promoters.isUserPromoter(user._id),
    ]);

    const token = signAuthToken({
      userId: user._id,
      email: user.email,
      name: user.name,
      role: 'student',
    });

    res.status(201).json({
      token,
      user: serializeUser({
        ...user,
        referralUnlocked: referralAccess.unlocked,
        accountTier: referralAccess.accountTier,
        referralCode: referralAccess.referralCode,
        isPromoter,
      }),
    });
  } catch (err) {
    console.error('Register account error:', err);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
      return;
    }

    const rawIdentifier = (parsed.data.identifier || parsed.data.email || '').trim();
    let user = null;

    if (rawIdentifier.includes('@')) {
      const emailCheck = z.string().email().safeParse(rawIdentifier);
      if (!emailCheck.success) {
        res.status(400).json({ error: 'Enter a valid email address or 10-digit mobile number' });
        return;
      }
      user = await db.users.findByEmail(rawIdentifier.toLowerCase());
    } else {
      const normalizedPhone = normalizePhoneNumber(rawIdentifier);
      if (!normalizedPhone) {
        res.status(400).json({ error: 'Enter a valid email address or 10-digit mobile number' });
        return;
      }
      user = await db.users.findByPhone(normalizedPhone);
    }

    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Invalid email/mobile or password (try Google Sign-In if registered via Google)' });
      return;
    }

    const match = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!match) {
      res.status(401).json({ error: 'Invalid email/mobile or password' });
      return;
    }

    const token = signAuthToken({
      userId: user._id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    const [referralAccess, isPromoter] = await Promise.all([
      getUserReferralAccess(user._id),
      db.promoters.isUserPromoter(user._id),
    ]);

    res.json({
      token,
      user: serializeUser({
        ...user,
        referralUnlocked: referralAccess.unlocked,
        accountTier: referralAccess.accountTier,
        referralCode: referralAccess.referralCode,
        isPromoter,
      }),
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await db.users.findById(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const [referralAccess, isPromoter] = await Promise.all([
      getUserReferralAccess(user._id),
      db.promoters.isUserPromoter(user._id),
    ]);
    res.json({
      user: serializeUser({
        ...user,
        referralUnlocked: referralAccess.unlocked,
        accountTier: referralAccess.accountTier,
        referralCode: referralAccess.referralCode,
        isPromoter,
      }),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.get('/admin/status', async (_req, res) => {
  try {
    const bootstrap = await db.adminBootstrap.get();
    res.json({
      envPasscodeConfigured: Boolean(env.adminPasscode),
      claimed: Boolean(bootstrap),
      needsFirstRunSetup: !env.adminPasscode && !bootstrap,
    });
  } catch {
    res.status(500).json({ error: 'Failed to check admin status' });
  }
});

router.post('/admin/claim', async (req, res) => {
  try {
    if (env.adminPasscode) {
      res.status(403).json({ error: 'Admin passcode is managed via server environment configuration' });
      return;
    }

    const existing = await db.adminBootstrap.get();
    if (existing) {
      res.status(409).json({ error: 'Admin access has already been claimed. Please sign in with the admin passcode.' });
      return;
    }

    const body = sanitizeInput(req.body);
    const parsed = adminClaimSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup inputs' });
      return;
    }

    const passcodeHash = await bcrypt.hash(parsed.data.passcode, 10);
    const created = await db.adminBootstrap.createOnce(parsed.data.adminEmail.toLowerCase(), passcodeHash);
    if (!created) {
      res.status(409).json({ error: 'Admin access has already been claimed' });
      return;
    }

    let adminUser = await db.users.findByEmail(created.adminEmail);
    if (!adminUser) {
      adminUser = await db.users.create({
        name: 'Contest Administrator',
        email: created.adminEmail,
        passwordHash: passcodeHash,
        role: 'admin',
        institution: 'IBS Scholarship Board',
        xp: 0,
        streakDays: 1,
      });
    }

    const token = signAuthToken(
      {
        userId: adminUser._id,
        email: adminUser.email,
        name: adminUser.name,
        role: 'admin',
        adminType: 'super_admin',
        adminPermissions: ALL_ADMIN_PERMISSIONS,
        adminRoleLabel: 'Super Admin',
      },
      '24h'
    );

    res.status(201).json({
      token,
      user: serializeUser({
        ...adminUser,
        role: 'admin',
        adminType: 'super_admin',
        adminPermissions: ALL_ADMIN_PERMISSIONS,
        adminRoleLabel: 'Super Admin',
      }),
    });
  } catch {
    res.status(500).json({ error: 'Failed to initialize admin access' });
  }
});

router.post('/admin/login', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = adminLoginSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin login' });
      return;
    }

    if (parsed.data.loginMode === 'sub_admin') {
      const subEmail = parsed.data.adminEmail?.trim().toLowerCase() || '';
      if (!subEmail) {
        res.status(400).json({ error: 'Sub-Admin email is required' });
        return;
      }
      const subAdmin = await db.subAdmins.findByEmail(subEmail);
      if (!subAdmin) {
        res.status(401).json({ error: 'Invalid Sub-Admin email or passcode' });
        return;
      }
      if (!subAdmin.isActive) {
        res.status(403).json({ error: 'Your Sub-Admin account has been paused by the Super Admin' });
        return;
      }
      const ok = await bcrypt.compare(parsed.data.passcode, subAdmin.passcodeHash);
      if (!ok) {
        res.status(401).json({ error: 'Invalid Sub-Admin email or passcode' });
        return;
      }

      await db.subAdmins.touchLastLogin(subAdmin.id);
      const permissions = sanitizeAdminPermissions(subAdmin.permissions);
      const token = signAuthToken(
        {
          userId: `subadmin:${subAdmin.id}`,
          subAdminId: subAdmin.id,
          email: subAdmin.email,
          name: subAdmin.name,
          role: 'admin',
          adminType: 'sub_admin',
          adminPermissions: permissions,
          adminRoleLabel: subAdmin.roleLabel,
        },
        '24h'
      );

      res.json({
        token,
        user: serializeUser({
          _id: `subadmin:${subAdmin.id}`,
          name: subAdmin.name,
          email: subAdmin.email,
          role: 'admin',
          institution: subAdmin.roleLabel,
          xp: 0,
          streakDays: 1,
          adminType: 'sub_admin',
          adminPermissions: permissions,
          adminRoleLabel: subAdmin.roleLabel,
        }),
      });
      return;
    }

    const bootstrap = await db.adminBootstrap.get();
    let authorized = false;

    if (env.adminPasscode) {
      authorized = parsed.data.passcode === env.adminPasscode;
    } else if (bootstrap) {
      authorized = await bcrypt.compare(parsed.data.passcode, bootstrap.passcodeHash);
    } else {
      res.status(400).json({ error: 'Admin passcode not yet configured. Complete first-run setup first.' });
      return;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Invalid administrator passcode' });
      return;
    }

    const adminEmail = parsed.data.adminEmail?.toLowerCase() || bootstrap?.adminEmail || 'admin@ibsscholarship.local';
    let adminUser = await db.users.findByEmail(adminEmail);
    if (!adminUser) {
      const hash = await bcrypt.hash(parsed.data.passcode, 10);
      adminUser = await db.users.create({
        name: 'Contest Administrator',
        email: adminEmail,
        passwordHash: hash,
        role: 'admin',
        institution: 'IBS Scholarship Board',
        xp: 0,
        streakDays: 1,
      });
    }

    const token = signAuthToken(
      {
        userId: adminUser._id,
        email: adminUser.email,
        name: adminUser.name,
        role: 'admin',
        adminType: 'super_admin',
        adminPermissions: ALL_ADMIN_PERMISSIONS,
        adminRoleLabel: 'Super Admin',
      },
      '24h'
    );

    res.json({
      token,
      user: serializeUser({
        ...adminUser,
        role: 'admin',
        adminType: 'super_admin',
        adminPermissions: ALL_ADMIN_PERMISSIONS,
        adminRoleLabel: 'Super Admin',
      }),
    });
  } catch {
    res.status(500).json({ error: 'Admin authentication failed' });
  }
});

export default router;
