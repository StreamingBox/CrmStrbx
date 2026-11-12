import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { newId } from "@/lib/db/ids";
import { isValidQuickReplyShortcut, normalizeQuickReplyShortcut } from "@/lib/quick-replies";
import { normalizePlatformAlias, priceTemplate, quotePlatformCombo, renderPlatformReply, validPriceTemplate, type PlatformPrice } from "@/lib/platform-prices";
import { applyInventoryStock } from "./inventory-stock";

const reserved = new Set(["proceso", "pago", "pagos", "nequi", "combo", "combos", "saludo", "enlace", "hogar", "celular", "cerrarsesion"]);
export const platformPriceInput = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(100),
  shortcut: z.string().trim().max(40).transform(normalizeQuickReplyShortcut)
    .refine((value) => isValidQuickReplyShortcut(value) && !reserved.has(value), "Atajo de plataforma inválido o reservado"),
  aliases: z.array(z.string().trim().min(2).max(80)).max(20),
  priceCop: z.number().int().min(1).max(100_000_000),
  durationDays: z.number().int().min(1).max(3660),
  enabled: z.boolean(),
  stockAvailable: z.boolean(),
}).strict();
export class PlatformPriceError extends Error {}

export async function listPlatformPrices(organizationId: string) {
  const platforms = await getDb().select().from(schema.commercialPlatform)
    .where(scoped(schema.commercialPlatform.organizationId, organizationId))
    .orderBy(asc(schema.commercialPlatform.name));
  return applyInventoryStock(organizationId, platforms);
}

export async function savePlatformPrice(organizationId: string, input: z.infer<typeof platformPriceInput>) {
  return getDb().transaction(async (tx) => {
    // El bloqueo de la organización serializa altas, incluso dos alias nuevos iguales.
    await tx.select({ id: schema.organization.id }).from(schema.organization)
      .where(eq(schema.organization.id, organizationId)).for("update");
    const catalog = await tx.select().from(schema.commercialPlatform)
      .where(scoped(schema.commercialPlatform.organizationId, organizationId));
    const current = input.id ? catalog.find((row) => row.id === input.id) : null;
    if (input.id && !current) throw new PlatformPriceError("Plataforma no encontrada");
    if (!current && catalog.length >= 200) throw new PlatformPriceError("El catálogo permite hasta 200 plataformas");
    if (current && current.shortcut !== input.shortcut) throw new PlatformPriceError("El atajo de una plataforma existente no se puede cambiar");
    const aliases = [...new Set([input.name, input.shortcut, ...input.aliases].map(normalizePlatformAlias))].filter(Boolean);
    if (aliases.some((alias) => reserved.has(alias) || !/[a-z]/.test(alias))) throw new PlatformPriceError("Usa nombres de plataforma como alias, no comandos de pago, saludo o soporte");
    if (catalog.some((row) => row.id !== input.id &&
      (row.shortcut === input.shortcut || [row.name, row.shortcut, ...row.aliases].some((alias) => aliases.includes(normalizePlatformAlias(alias)))))) {
      throw new PlatformPriceError("Otra plataforma ya usa ese atajo o alias");
    }
    const [reply] = await tx.select().from(schema.quickReply)
      .where(scoped(schema.quickReply.organizationId, organizationId, eq(schema.quickReply.shortcut, input.shortcut))).limit(1);
    const template = reply ? priceTemplate(reply.body) : "{{plataforma}}: ${{precio}} COP por {{dias}} días.";
    if (!validPriceTemplate(template)) {
      throw new PlatformPriceError(`Edita /${input.shortcut} para incluir {{precio}} y {{dias}} antes de vincularla`);
    }
    const now = new Date();
    if (reply) await tx.update(schema.quickReply).set({ body: template, updatedAt: now })
      .where(scoped(schema.quickReply.organizationId, organizationId, eq(schema.quickReply.id, reply.id)));
    else await tx.insert(schema.quickReply).values({ id: newId("quickReply"), organizationId, shortcut: input.shortcut, body: template, createdAt: now, updatedAt: now });
    const platform = { name: input.name, shortcut: input.shortcut, priceCop: input.priceCop,
      durationDays: input.durationDays, enabled: input.enabled, stockAvailable: input.stockAvailable, aliases, updatedAt: now };
    const id = current?.id ?? newId("commercialPlatform");
    if (current) await tx.update(schema.commercialPlatform).set(platform)
      .where(scoped(schema.commercialPlatform.organizationId, organizationId, eq(schema.commercialPlatform.id, id)));
    else await tx.insert(schema.commercialPlatform).values({ ...platform, id, organizationId, createdAt: now });
    return { ...platform, id };
  });
}

export async function resolveQuickReplyPrices<T extends { shortcut: string; body: string }>(organizationId: string, replies: T[], platforms?: PlatformPrice[]) {
  const catalog = platforms ?? await listPlatformPrices(organizationId);
  return replies.flatMap((reply) => {
    const shortcut = normalizeQuickReplyShortcut(reply.shortcut);
    if (["combo", "combos"].includes(shortcut)) {
      const preferred = ["netflix", "prime", "disney"];
      const offers = catalog.filter((row) => row.enabled && row.stockAvailable && replies.some((entry) => normalizeQuickReplyShortcut(entry.shortcut) === row.shortcut && validPriceTemplate(priceTemplate(entry.body))))
        .sort((a, b) => (preferred.indexOf(a.shortcut) < 0 ? 100 : preferred.indexOf(a.shortcut)) - (preferred.indexOf(b.shortcut) < 0 ? 100 : preferred.indexOf(b.shortcut))).slice(0, 3);
      const examples: string[] = [];
      for (let a = 0; a < offers.length; a++) for (let b = a + 1; b < offers.length; b++) {
        const first = offers[a], second = offers[b];
        if (first && second) examples.push(`• ${quotePlatformCombo([first, second])}`);
      }
      const comboText = examples.join("\n");
      const templateBody = reply.body;
      const body = templateBody.includes("{{combos}}") ? templateBody.replaceAll("{{combos}}", comboText)
        : comboText ? `${templateBody}\n\nEjemplos con las tarifas actuales:\n${comboText}` : templateBody;
      return [{ ...reply, body, templateBody }];
    }
    const platform = catalog.find((row) => row.shortcut === shortcut);
    if (!platform) return /\{\{(?:precio|dias|plataforma)\}\}/.test(reply.body) ? [] : [reply];
    if (!platform.enabled) return [];
    const templateBody = priceTemplate(reply.body);
    if (!validPriceTemplate(templateBody)) return [];
    return [{ ...reply, body: renderPlatformReply(templateBody, platform), templateBody, platformId: platform.id }];
  });
}

export async function prepareLinkedReply(organizationId: string, shortcut: string, body: string) {
  if (["combo", "combos"].includes(shortcut)) {
    if (/\$\s*\d|(?:valor|precio)\s*(?:de|es|:)?\s*\d/gi.test(body)) throw new PlatformPriceError("Las tarifas de combos se calculan desde el catálogo. Usa {{combos}} para incluir los ejemplos actuales");
    return body;
  }
  const platform = (await listPlatformPrices(organizationId)).find((row) => row.shortcut === shortcut);
  if (!platform) return body;
  const template = priceTemplate(body);
  if (!validPriceTemplate(template)) throw new PlatformPriceError("Esta plataforma usa la tarifa central: incluye {{precio}} y {{dias}} en el texto");
  return template;
}

const importNames: Record<string, { name: string; aliases: string[] }> = {
  netflix: { name: "Netflix", aliases: ["netflix"] },
  prime: { name: "Prime Video", aliases: ["prime", "amazon", "amazon prime", "amazon prime video"] },
  disney: { name: "Disney", aliases: ["disney", "disney plus"] },
  crunchyroll: { name: "Crunchyroll", aliases: ["crunchyroll"] },
  paramount: { name: "Paramount", aliases: ["paramount", "paramount plus"] },
  max: { name: "HBO/Max", aliases: ["hbo", "max", "hbo max"] },
};

/** Importación explícita; no aprende importes de conversaciones ni sobrescribe tarifas. */
export async function importApprovedPlatformPrices(organizationId: string) {
  const replies = await getDb().select().from(schema.quickReply).where(scoped(schema.quickReply.organizationId, organizationId));
  const existing = await listPlatformPrices(organizationId);
  let imported = 0;
  for (const reply of replies) {
    const shortcut = normalizeQuickReplyShortcut(reply.shortcut);
    const known = importNames[shortcut];
    if (!known || existing.some((row) => row.shortcut === shortcut)) continue;
    const amounts = [...reply.body.matchAll(/(?:\$\s*|(?:valor|precio)\s*(?:de|es|:)?\s*\$?\s*)(\d+(?:[.,]\d{3})*)/gi)].map((match) => Number(match[1]?.replace(/[.,]/g, "")));
    const days = [...reply.body.matchAll(/\b(\d{1,3})\s*d[ií]as\b/gi)].map((match) => Number(match[1]));
    if (new Set(amounts).size !== 1 || new Set(days).size !== 1) continue;
    const input = platformPriceInput.safeParse({ ...known, shortcut, priceCop: amounts[0], durationDays: days[0], enabled: true, stockAvailable: false });
    if (!input.success) continue;
    if (!validPriceTemplate(priceTemplate(reply.body))) continue;
    try {
      await savePlatformPrice(organizationId, input.data);
      imported++;
    } catch (error) {
      if (!(error instanceof PlatformPriceError)) throw error;
    }
  }
  return imported;
}
