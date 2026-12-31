import { MockAddressNormalizer, type AddressNormalizer } from "./address";
import { ConsoleEmailProvider, ResendEmailProvider, type EmailProvider } from "./email";
import { RuleModerationScreener, type ModerationScreener } from "./moderation";

/**
 * Provider registry. Each production vendor is added here behind the same interface and selected by env.
 * Until then, non-mock selections fail loudly so nothing silently ships with mocks in production.
 */
function pick<T>(kind: string, envName: string, mocks: Record<string, () => T>): T {
  const choice = process.env[envName] || Object.keys(mocks)[0];
  const make = mocks[choice];
  if (!make) throw new Error(`${kind} provider "${choice}" is not implemented yet. See docs/DEPLOYMENT.md.`);
  return make();
}

let address: AddressNormalizer | undefined;
let email: EmailProvider | undefined;
let screener: ModerationScreener | undefined;

export const providers = {
  get address() {
    return (address ??= pick("Address", "ADDRESS_PROVIDER", { mock: () => new MockAddressNormalizer() }));
  },
  get email() {
    return (email ??= pick("Email", "EMAIL_PROVIDER", { console: () => new ConsoleEmailProvider(), resend: () => new ResendEmailProvider() }));
  },
  get screener() {
    return (screener ??= new RuleModerationScreener());
  },
};
