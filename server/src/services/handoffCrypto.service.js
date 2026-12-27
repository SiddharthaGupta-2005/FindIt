import crypto from 'node:crypto';

function deriveKey(env) {
  const secret = env?.HANDOFF_ENCRYPTION_KEY?.trim() || env?.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET or HANDOFF_ENCRYPTION_KEY is required for handoff crypto');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

export function createHandoffCrypto(env) {
  const key = deriveKey(env);

  function generateHandoffPin() {
    return String(crypto.randomInt(100000, 999999));
  }

  function hashHandoffPin(claimId, pin) {
    return crypto
      .createHmac('sha256', key)
      .update(`${claimId}:${String(pin)}`)
      .digest('hex');
  }

  function verifyHandoffPin(claimId, pin, expectedHash) {
    if (!expectedHash || typeof pin !== 'string') {
      return false;
    }
    const candidateHex = hashHandoffPin(claimId, pin);
    const candidateBuf = Buffer.from(candidateHex, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (candidateBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(candidateBuf, expectedBuf);
  }

  function encryptPin(pin) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([
      cipher.update(String(pin), 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  function decryptPin(enc) {
    if (!enc || typeof enc !== 'string') return null;
    const parts = enc.split(':');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }

  return {
    generateHandoffPin,
    hashHandoffPin,
    verifyHandoffPin,
    encryptPin,
    decryptPin,
  };
}
