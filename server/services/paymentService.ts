import crypto from 'crypto';
import { env } from '../config/env.js';

export interface GatewayOrderResult {
  orderId: string;
  gateway: 'razorpay' | 'sandbox_hmac';
  keyId?: string;
  amountPaise: number;
  currency: 'INR';
}

export async function createGatewayOrder(amountInr: number, receipt: string): Promise<GatewayOrderResult> {
  const amountPaise = Math.round(amountInr * 100);

  if (env.hasLiveRazorpay) {
    const auth = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Razorpay order creation failed: ${text}`);
    }
    const data = (await resp.json()) as { id: string };
    return {
      orderId: data.id,
      gateway: 'razorpay',
      keyId: env.razorpayKeyId,
      amountPaise,
      currency: 'INR',
    };
  }

  // Signed HMAC-SHA256 gateway order for sandbox / preview
  const orderId = `order_${crypto.randomBytes(8).toString('hex')}`;
  return {
    orderId,
    gateway: 'sandbox_hmac',
    amountPaise,
    currency: 'INR',
  };
}

export function generateSandboxPaymentSignature(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', env.razorpayKeySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function verifyGatewaySignature(orderId: string, paymentId: string, signature: string): boolean {
  const expected = crypto
    .createHmac('sha256', env.razorpayKeySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf-8');
  const providedBuf = Buffer.from(signature, 'utf-8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyWebhookSignature(rawBody: string, headerSignature: string): boolean {
  const expected = crypto
    .createHmac('sha256', env.paymentWebhookSecret)
    .update(rawBody)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf-8');
  const providedBuf = Buffer.from(headerSignature, 'utf-8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
