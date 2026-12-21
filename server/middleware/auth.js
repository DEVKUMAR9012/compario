import jwt from 'jsonwebtoken';
import { findUserById } from '../store.js';

function getJwtSecret() {
  return process.env.JWT_SECRET || 'compario_secret_key';
}

export function extractTokenFromRequest(req) {
  const authHeader = req.headers?.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return (
    req.cookies?.compario_token ||
    (bearer && bearer !== 'null' && bearer !== 'undefined' ? bearer : '')
  );
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const user = await findUserById(decoded?.id);
    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    res.locals.account = {
      id: String(user._id || user.id), isVerified: user.isVerified,
      verifiedPhone: user.verifiedPhone, phoneReview: user.phoneReview,
      searchTopics: user.searchTopics || [],
      feedEvents: user.feedEvents || [],
    };
    req.user = {
      id: String(user._id || user.id),
      email: user.email,
      name: user.name || '',
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      req.user = null;
      return next();
    }

    const decoded = jwt.verify(token, getJwtSecret());
    if (!decoded?.id) {
      req.user = null;
      return next();
    }

    const user = await findUserById(decoded.id);
    req.user = user
      ? {
          id: String(user._id || user.id),
          email: user.email,
          name: user.name || '',
        }
      : {
          id: String(decoded.id),
          email: decoded.email || '',
          name: decoded.name || '',
        };
    return next();
  } catch {
    req.user = null;
    return next();
  }
}
