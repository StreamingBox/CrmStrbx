/**
 * Hook de arranque de Next. El trabajo real vive en instrumentation-node.ts
 * (import dinámico condicionado al runtime para que el bundler edge no
 * intente resolver dependencias de Node como `mysql2`).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const {
      checkMediaDir,
      cleanupOrphanRuns,
      encryptLegacySecrets,
      resumeDispatch,
      startGoogleContactsSyncWorker,
      startSalesReminderWorkerIfEnabled,
      startDailyConversationLearningWorker,
      startMarketplaceGreetingWorker,
      startAwayWorker,
      resumeWhatsappOnBoot,
    } =
      await import("./instrumentation-node");
    await checkMediaDir();
    await cleanupOrphanRuns();
    await encryptLegacySecrets();
    resumeDispatch();
    startGoogleContactsSyncWorker();
    startSalesReminderWorkerIfEnabled();
    startDailyConversationLearningWorker();
    startMarketplaceGreetingWorker();
    startAwayWorker();
    resumeWhatsappOnBoot();
  }
}
