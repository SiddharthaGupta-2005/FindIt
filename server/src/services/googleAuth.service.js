import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../middleware/errorHandler.js';

export function createGoogleTokenVerifier(googleClientId) {
  const client = new OAuth2Client(googleClientId);

  return async function verifyGoogleToken(idToken) {
    try {
      const ticket = await client.verifyIdToken({
        idToken,
        audience: googleClientId,
      });
      const payload = ticket.getPayload();
      if (!payload?.sub || !payload?.email) {
        throw new Error('Missing required claims in Google ID token');
      }
      return {
        sub: payload.sub,
        email: payload.email,
        email_verified: payload.email_verified,
        name: payload.name || payload.email,
        picture: payload.picture ?? null,
      };
    } catch (_err) {
      throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid or expired Google token');
    }
  };
}
