import { resumeConfiguredWhatsappWebAccounts } from "./client";

const RESUME_INTERVAL_MS = 30_000;
type ResumeCheck = { promise: Promise<void>; nextCheckAt: number };
const runtime = globalThis as typeof globalThis & {
  __strbxWhatsappResumeChecks?: Map<string, ResumeCheck>;
};

/** Una revisión por organización, compartida entre navegaciones simultáneas. */
export function resumeWhatsappForNavigation(organizationId: string): Promise<void> {
  const checks = (runtime.__strbxWhatsappResumeChecks ??= new Map());
  const existing = checks.get(organizationId);
  if (existing && Date.now() < existing.nextCheckAt) return existing.promise;

  const check: ResumeCheck = {
    nextCheckAt: Infinity,
    promise: Promise.resolve().then(async () => {
      try {
        await resumeConfiguredWhatsappWebAccounts(organizationId);
        check.nextCheckAt = Date.now() + RESUME_INTERVAL_MS;
      } catch (error) {
        checks.delete(organizationId);
        throw error;
      }
    }),
  };
  checks.set(organizationId, check);
  return check.promise;
}
