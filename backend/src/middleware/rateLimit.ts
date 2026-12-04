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

// The invite-code redemption endpoint -- defense in depth against brute-forcing
// a code, alongside the codes' own high entropy (06-security-architecture.md §3/§5).
export const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});
