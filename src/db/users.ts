import { eq } from 'drizzle-orm';
import { pgDb } from './index.ts';
import { users } from './schema.ts';
import { generateUniqueReferralCode } from '../../server/services/referralService.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  profile?: {
    name?: string;
    state?: string;
    institution?: string;
    role?: 'student' | 'admin';
  }
) {
  const normalizedEmail = email.trim().toLowerCase();
  const displayName =
    profile?.name?.trim() ||
    normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ') ||
    'Scholar';

  try {
    const existingByEmail = await pgDb
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail[0] && existingByEmail[0].uid !== uid) {
      const referralCode = existingByEmail[0].referralCode || (await generateUniqueReferralCode());
      const updated = await pgDb
        .update(users)
        .set({
          uid,
          referralCode,
          name: profile?.name?.trim() || existingByEmail[0].name,
          state: profile?.state?.trim() || existingByEmail[0].state,
          institution: profile?.institution?.trim() || existingByEmail[0].institution,
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return updated[0];
    }

    const existingByUid = await pgDb
      .select({ referralCode: users.referralCode })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    const referralCode = existingByUid[0]?.referralCode || (await generateUniqueReferralCode());

    const result = await pgDb
      .insert(users)
      .values({
        uid,
        name: displayName,
        email: normalizedEmail,
        passwordHash: '',
        role: profile?.role || 'student',
        state: profile?.state?.trim() || '',
        institution: profile?.institution?.trim() || profile?.state?.trim() || '',
        xp: 100,
        streakDays: 1,
        referralCode,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          referralCode,
          ...(profile?.name?.trim() ? { name: profile.name.trim() } : {}),
          ...(profile?.state?.trim() ? { state: profile.state.trim() } : {}),
          ...(profile?.institution?.trim() ? { institution: profile.institution.trim() } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
