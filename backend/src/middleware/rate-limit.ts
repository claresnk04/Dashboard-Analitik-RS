const { rateLimit } = require('express-rate-limit');

const DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_LOGIN_RATE_LIMIT_MAX = 10;

function getPositiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const loginRateLimiter = rateLimit({
  windowMs: getPositiveInteger(
    process.env.LOGIN_RATE_LIMIT_WINDOW_MS,
    DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS
  ),
  limit: getPositiveInteger(
    process.env.LOGIN_RATE_LIMIT_MAX,
    DEFAULT_LOGIN_RATE_LIMIT_MAX
  ),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_req, res, _next, options) => {
    const retryAfterSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      code: 'LOGIN_RATE_LIMITED',
      message: 'Terlalu banyak percobaan login. Silakan coba lagi nanti.',
    });
  },
});

module.exports = {
  loginRateLimiter,
};

export {};
