import {
  AUTH_COOKIE_NAME,
  getClearCookieOptions,
  getCookieOptions,
  signAuthToken,
} from '../services/jwt.service.js';
import { toSafeUser, upsertGoogleUser } from '../repositories/user.repository.js';
import { AppError } from '../middleware/errorHandler.js';

export function createAuthController({ prisma, verifyGoogleToken, env }) {
  async function googleLogin(req, res, next) {
    try {
      const { idToken } = req.body;
      const profile = await verifyGoogleToken(idToken);

      if (profile.email_verified !== true) {
        return next(
          new AppError(403, 'EMAIL_NOT_VERIFIED', 'Google account email is not verified')
        );
      }

      const normalizedEmail = profile.email.trim().toLowerCase();
      if (env.ALLOWED_EMAIL_DOMAINS.length > 0) {
        const atIndex = normalizedEmail.lastIndexOf('@');
        const domain = atIndex >= 0 ? normalizedEmail.slice(atIndex + 1) : '';
        if (!env.ALLOWED_EMAIL_DOMAINS.includes(domain)) {
          return next(
            new AppError(403, 'DOMAIN_NOT_ALLOWED', 'Email domain is not allowed')
          );
        }
      }

      const role = Array.isArray(env.ADMIN_EMAILS) && env.ADMIN_EMAILS.includes(normalizedEmail)
        ? 'admin'
        : 'student';

      const user = await upsertGoogleUser(prisma, {
        googleSub: profile.sub,
        email: normalizedEmail,
        name: profile.name || normalizedEmail,
        avatarUrl: profile.picture ?? null,
        role,
      });

      const token = signAuthToken(user, env);
      res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions(env));

      return res.status(200).json({ user: toSafeUser(user) });
    } catch (err) {
      return next(err);
    }
  }

  function me(req, res) {
    return res.status(200).json({ user: req.user });
  }

  function logout(_req, res) {
    res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions(env));
    return res.status(200).json({ ok: true });
  }

  return {
    googleLogin,
    me,
    logout,
  };
}
