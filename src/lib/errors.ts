/** Errors whose message is safe to show to the user. Anything else becomes a generic message. */
export class UserError extends Error {
  constructor(message: string, public code = "user_error", public fieldErrors?: Record<string, string>) {
    super(message);
  }
}
export function isUserError(e: unknown): e is UserError {
  return e instanceof UserError;
}
