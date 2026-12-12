import { customAlphabet } from "nanoid";

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
const nano = customAlphabet(alphabet, 20);

const prefixes = {
  organization: "org",
  member: "mem",
  contact: "ct",
  conversation: "cv",
  conversationTag: "tag",
  conversationTagAssignment: "tga",
  message: "msg",
  lead: "ld",
  stage: "stg",
  leadStageEvent: "lse",
  credentials: "cred",
  agentProfile: "agp",
  kbEntry: "kb",
  template: "tpl",
  quickReply: "qr",
  commercialPlatform: "plat",
  testRun: "run",
  testCase: "case",
  mediaAsset: "ma",
  // 015 — motor de agenda
  calendarSettings: "cal",
  booking: "bk",
  offeredSlot: "ofs",
  zoomCredentials: "zcred",
  googleCredentials: "gcred",
  googleContactsCredentials: "gccred",
  googleContactsOauthAttempt: "goauth",
  googleContactsSync: "gcsync",
  // 016 — atribución de anuncios
  adAttribution: "att",
  conversionEvent: "cve",
  capiSettings: "capi",
  // Ajustes → IA (issue #85)
  aiCredentials: "aicred",
  // 021 — despacho al cerebro
  dispatch: "dsp",
  automationEvent: "aevt",
  // 026 — el aviso de que una conversación se eliminó
  olvido: "olv",
  // Sesiones persistentes de WhatsApp Web
  whatsappWebAccount: "waweb",
  recycledContactNumber: "cnum",
  saleReminder: "srem",
  streamingBoxSale: "sbsale",
  streamingBoxSalesOperation: "sbo",
  streamingBoxSupportDelivery: "sbsup",
  streamingBoxCodeAutomation: "sbcode",
  streamingBoxCodeRequest: "sbcreq",
  streamingBoxCodeCooldown: "sbcool",
  streamingBoxCodeOrderCooldown: "sbocool",
  awayActivation: "away",
  awayReply: "awrep",
  pushDevice: "pdev",
} as const;

export type IdKind = keyof typeof prefixes;

export function newId(kind: IdKind): string {
  return `${prefixes[kind]}_${nano()}`;
}
