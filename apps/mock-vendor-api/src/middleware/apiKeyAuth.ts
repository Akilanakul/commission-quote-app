import crypto from 'node:crypto';

/**
 * Constant-time API key comparison using SHA-256 digests so timing attacks
 * cannot infer key length or matching prefixes.
 */
export function verifyApiKey(provided: string | undefined, expected: string): boolean {
  if (!provided) {
    return false;
  }

  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}
