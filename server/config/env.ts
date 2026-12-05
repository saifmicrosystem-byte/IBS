import crypto from 'crypto';

const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_PAYMENT_SECRET = crypto.randomBytes(32).toString('hex');

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: (process.env.JWT_SECRET || '').trim() || EPHEMERAL_JWT_SECRET,
  adminPasscode: (process.env.ADMIN_PASSCODE || '').trim(),
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim() || EPHEMERAL_PAYMENT_SECRET,
  paymentWebhookSecret: (process.env.PAYMENT_WEBHOOK_SECRET || '').trim() || EPHEMERAL_PAYMENT_SECRET,
  hasLiveRazorpay: Boolean((process.env.RAZORPAY_KEY_ID || '').trim() && (process.env.RAZORPAY_KEY_SECRET || '').trim()),
};
