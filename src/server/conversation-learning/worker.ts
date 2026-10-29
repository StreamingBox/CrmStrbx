import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { analizarDiaAnterior, fechaAnteriorBogota } from "@/server/conversation-learning/service";

const ZONA = "America/Bogota";
const POLL_MS = 15 * 60 * 1000;
const RETRY_WINDOW_MS = 5 * 60 * 1000;
const LEGACY_FORMAT_ERROR = "La API respondió, pero el modelo no devolvió un análisis válido. Se intentará una vez más automáticamente.";
const V1_10_50_SCHEMA_ERROR = "El reintento con el formato corregido también falló. El modelo devolvió campos fuera del formato esperado; no se guardaron propuestas.";
let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;

function horaBogota(): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONA,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  return Number(hour);
}

async function runOnce(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    // Corre una vez pasada la 1:00 a. m. local; el ciclo vence cada 15 min.
    // La fila única organización+fecha impide duplicar llamadas entre procesos.
    if (horaBogota() >= 2) {
      const organizations = await getDb().select({ id: schema.organization.id })
        .from(schema.organization).limit(100);
      for (const organization of organizations) {
        try {
          const [previousRun] = await getDb().select({
            status: schema.conversationLearningRun.status,
            startedAt: schema.conversationLearningRun.startedAt,
            createdAt: schema.conversationLearningRun.createdAt,
            error: schema.conversationLearningRun.error,
          }).from(schema.conversationLearningRun).where(and(
            eq(schema.conversationLearningRun.organizationId, organization.id),
            eq(schema.conversationLearningRun.localDate, fechaAnteriorBogota()),
          )).limit(1);
          const oneAutomaticRetry = previousRun?.status === "failed"
            && Date.now() - previousRun.startedAt.getTime() >= POLL_MS
            && previousRun.startedAt.getTime() - previousRun.createdAt.getTime() < RETRY_WINDOW_MS;
          // Única recuperación de la versión anterior, cuyo esquema JSON era ambiguo.
          const oneFormatRevisionRetry = previousRun?.status === "failed"
            && previousRun.error === LEGACY_FORMAT_ERROR;
          const oneSchemaCompatibilityRetry = previousRun?.status === "failed"
            && previousRun.error === V1_10_50_SCHEMA_ERROR;
          const result = await analizarDiaAnterior(organization.id, {
            retryFailed: oneAutomaticRetry || oneFormatRevisionRetry || oneSchemaCompatibilityRetry,
          });
          if (!result.reused && result.run.status === "done") {
            console.log(`[learning] análisis diario ${result.run.localDate} completado; ${result.run.analyzedConversations} chats, ${result.run.proposedRules} propuestas`);
          } else if (!result.reused && result.run.status === "failed") {
            if (oneAutomaticRetry || oneFormatRevisionRetry || oneSchemaCompatibilityRetry) {
              const error = oneSchemaCompatibilityRetry
                ? `La repetición final con validación ampliada también falló. ${result.run.error ?? "Revisa Ajustes → IA."}`
                : oneFormatRevisionRetry
                ? `El reintento con el formato corregido también falló. ${result.run.error ?? "Revisa Ajustes → IA."}`
                : `El único reintento automático de hoy también falló. ${result.run.error ?? "Revisa Ajustes → IA."}`;
              await getDb().update(schema.conversationLearningRun).set({ error })
                .where(eq(schema.conversationLearningRun.id, result.run.id));
            }
            console.error(`[learning] análisis diario ${result.run.localDate} falló; se mostrará el motivo en Aprendizaje`);
          }
        } catch {
          console.error("[learning] no se pudo iniciar el análisis diario");
        }
      }
    }
  } catch {
    console.error("[learning] no se pudo revisar la cola del análisis diario");
  } finally {
    busy = false;
    timer = setTimeout(() => void runOnce(), POLL_MS);
    timer.unref?.();
  }
}

export function startConversationLearningWorker(): void {
  if (timer) return;
  timer = setTimeout(() => void runOnce(), 45_000);
  timer.unref?.();
  console.log("[boot] aprendizaje diario de conversaciones activo (America/Bogota)");
}

