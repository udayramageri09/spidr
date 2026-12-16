import rateLimit from "express-rate-limit";

// Thresholds are an implementation-time tuning decision, not an architectural one
// (docs/architecture/06-security-architecture.md §5) -- the control's existence and
// placement on these routes is what matters here.
export const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

// B7: "the same rate limit as login" means the same threshold, not literally
// sharing loginLimiter's own counter -- every limiter in this file is its
// own instance (even registerLimiter/loginLimiter, which differ only in
// `limit`), so a login attempt and a password-change attempt never draw
// down the same budget for one caller.
export const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

// The invite-code redemption endpoint -- defense in depth against brute-forcing
// a code, alongside the codes' own high entropy (06-security-architecture.md §3/§5).
export const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

// Demo-session creation (decision B19): each call provisions a real user plus
// a dozen-plus service rows, more expensive than a plain register, so this is
// stricter than registerLimiter's 20/15min.
export const demoLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});
