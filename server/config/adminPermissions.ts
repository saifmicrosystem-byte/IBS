export const ADMIN_PERMISSION_KEYS = [
  'questions',
  'contests',
  'leaderboards',
  'deposits',
  'withdrawals',
  'payment_settings',
  'referrals',
  'reports',
  'promoters',
  'studyhub',
  'students',
  'overview',
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSION_KEYS)[number];

export const ALL_ADMIN_PERMISSIONS: AdminPermissionKey[] = [...ADMIN_PERMISSION_KEYS];

const VALID_PERMISSION_SET = new Set<string>(ADMIN_PERMISSION_KEYS);

export function sanitizeAdminPermissions(input: unknown): AdminPermissionKey[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<AdminPermissionKey>();
  for (const item of input) {
    if (typeof item === 'string' && VALID_PERMISSION_SET.has(item)) {
      seen.add(item as AdminPermissionKey);
    }
  }
  return Array.from(seen);
}
