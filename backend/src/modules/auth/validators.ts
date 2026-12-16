import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100, "Name must be at most 100 characters"),
  // Transforms must run before the format check -- trim/lowercase first, then
  // validate the already-normalized value, not the other way around.
  email: z.string().trim().toLowerCase().max(255).email("Invalid email address"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128, "Password must be at most 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one digit"),
});
export type RegisterInput = z.infer<typeof registerSchema>;

// Deliberate asymmetry: login only checks presence, not the register-time policy
// above -- a password set under an older/looser policy must still be able to log
// in. Policy is enforced only at the point a password is *set* (register now;
// a future password-change endpoint later).
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});
export type LoginInput = z.infer<typeof loginSchema>;

// B7: newPassword enforces the same policy as registration (the asymmetry
// comment above is about *login*, not about setting a password -- this is a
// set-password path, same family as register). currentPassword only checks
// presence; its correctness is verified against the stored hash in the
// service layer, not here.
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128, "Password must be at most 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one digit"),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
