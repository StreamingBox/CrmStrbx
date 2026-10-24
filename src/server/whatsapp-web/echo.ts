/** Espera solo envíos reales en curso; un mensaje del teléfono no espera un temporizador fijo. */
export async function reconcileWhatsappEcho(
  pendingSends: Promise<unknown>[],
  shouldImport: () => boolean,
  importMessage: () => Promise<void>
) {
  await Promise.allSettled(pendingSends);
  if (shouldImport()) await importMessage();
}
