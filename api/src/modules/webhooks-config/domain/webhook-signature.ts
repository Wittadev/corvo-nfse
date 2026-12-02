import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_WEBHOOK_TOLERANCE_SEC = 300;

/**
 * Signs an exact raw JSON body using the `t=<unix>,v1=<hex>` format
 * where the HMAC-SHA256 input is `<t>.<rawBody>`.
 */
export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): { header: string; timestamp: number; signature: string } {
  const signature = createHmac('sha256', secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest('hex');
  return {
    timestamp: timestampSec,
    signature,
    header: `t=${timestampSec},v1=${signature}`,
  };
}

/**
 * Verifies an incoming `X-Conceito-Signature` header (`t=<unix>,v1=<hex>`)
 * against the exact raw request body in constant time, rejecting timestamps
 * outside `toleranceSec` (default 300s).
 */
export function verifyWebhookSignature(
  rawBody: string,
  header: string | undefined,
  secret: string,
  toleranceSec: number = DEFAULT_WEBHOOK_TOLERANCE_SEC,
  nowSec: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!header || !secret) return false;

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of header.split(',')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === 't') {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === 'v1' && /^[0-9a-f]+$/i.test(val)) {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) return false;
  if (toleranceSec >= 0 && Math.abs(nowSec - timestamp) > toleranceSec) {
    return false;
  }

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, 'hex');
    return (
      sigBuf.length === expectedBuf.length &&
      timingSafeEqual(sigBuf, expectedBuf)
    );
  });
}
