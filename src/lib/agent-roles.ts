/**
 * 034 — Roles como datos.
 *
 * Un rol es lo que hace el agente: instrucciones, herramientas encendidas y
 * las personas con que el Laboratorio lo prueba. El runtime es uno y vive en
 * el cerebro; lo que cambia de un negocio a otro vive aquí y en el perfil, y
 * viaja por `GET /api/bot/profile`. Encender o apagar una herramienta es
 * editar el perfil, sin redesplegar nada.
 *
 * Puro y sin dependencias del servidor: lo usan la API, la pantalla Agente y
 * el Laboratorio.
 */

export type ClaveHerramienta =
  | "ficha"
  | "agendar"
  | "reprogramar"
  | "salida"
  | "escalar"
  /** Permiso de ejecución dinámica del agente externo; no aparece en Ajustes. */
  | "codigos";

export type Herramienta = {
  clave: ClaveHerramienta;
  etiqueta: string;
  descripcion: string;
  /** Solo existe con la bandera `AGENDA` encendida. */
  agenda?: true;
  /** Red de seguridad: no se apaga (spec 034, D2). */
  fija?: true;
};

/** Regla de inicio comercial enviada también a perfiles ya guardados. */
export const REGLA_ENLACE_MARKETPLACE =
  "FACEBOOK MARKETPLACE: si el primer mensaje incluye un enlace a Facebook Marketplace y solo saluda o pregunta si sigue disponible, trata el enlace como referencia al anuncio, no como una plataforma elegida. Responde una sola vez con el saludo configurado en greeting y pregunta qué plataforma o producto le interesa. No deduzcas la plataforma por el enlace, su ID ni el anuncio. Si el texto nombra claramente una plataforma o producto, responde directamente con la información configurada; si el cliente ya saludó y el agente aún no le ha respondido, reconoce primero ese saludo según la regla de saludo previo a cotizar. No repitas el saludo en turnos posteriores.";

/** Respuesta cálida cuando el cliente saluda y enseguida pregunta por un producto. */
export const REGLA_SALUDO_PREVIO_A_COTIZAR =
  "SALUDO PREVIO A COTIZAR: si el cliente ya saludó y el agente todavía no respondió, contesta la pregunta concreta usando la información o respuesta rápida aprobada. El CRM antepone automáticamente un único saludo según la hora de America/Bogota (05:00–11:59 Buenos días, 12:00–18:59 Buenas tardes, 19:00–04:59 Buenas noches); no agregues otro saludo ni envíes la respuesta rápida desnuda por separado. Conserva exactamente el precio y las condiciones aprobadas. Si el agente ya respondió en esta conversación, no repitas el saludo. Esta regla prevalece sobre instrucciones generales que indiquen responder sin saludo cuando el cliente ya nombra un producto. No inventes beneficios, condiciones ni datos.";

/** El catálogo. Las claves son contrato con el cerebro: no se renombran. */
export const HERRAMIENTAS: readonly Herramienta[] = [
  {
    clave: "ficha",
    etiqueta: "Llenar la ficha",
    descripcion:
      "Anota lo que aprende del cliente en su ficha del CRM.",
  },
  {
    clave: "agendar",
    etiqueta: "Agendar citas",
    descripcion: "Ofrece horarios reales de la agenda y reserva el que elija el cliente.",
    agenda: true,
  },
  {
    clave: "reprogramar",
    etiqueta: "Reprogramar citas",
    descripcion: "Mueve una cita ya reservada a otro horario ofrecido.",
    agenda: true,
  },
  {
    clave: "salida",
    etiqueta: "Salida digna",
    descripcion: "Despide con amabilidad a quien no califica, con recursos si los hay.",
  },
  {
    clave: "escalar",
    etiqueta: "Pasar a una persona",
    descripcion:
      "Cuando el cliente lo pide, ante hostilidad o lo que no sabe. Siempre encendida.",
    fija: true,
  },
];

export const CLAVES_HERRAMIENTA: readonly ClaveHerramienta[] = HERRAMIENTAS.map(
  (h) => h.clave
);

export function esClaveHerramienta(valor: unknown): valor is ClaveHerramienta {
  return typeof valor === "string" && (CLAVES_HERRAMIENTA as string[]).includes(valor);
}

/**
 * Las herramientas encendidas de un perfil: `null` = todas (lo que tiene una
 * instalación que actualiza). `escalar` siempre va, y en el orden del
 * catálogo. Lo que no es del catálogo se ignora.
 */
export function herramientasEfectivas(
  tools: readonly string[] | null | undefined
): ClaveHerramienta[] {
  if (!tools) return [...CLAVES_HERRAMIENTA];
  const encendidas = new Set(tools.filter(esClaveHerramienta));
  return HERRAMIENTAS.filter((h) => h.fija || encendidas.has(h.clave)).map((h) => h.clave);
}

export type ClaveRol = "calificador" | "asistente_comercial";

export type Rol = {
  clave: ClaveRol;
  etiqueta: string;
  descripcion: string;
  instrucciones: string;
  reglasDeEscalado: string;
  herramientas: readonly ClaveHerramienta[];
  /** Claves de las personas del Laboratorio (`src/server/lab/personas.ts`). */
  personas: readonly string[];
};

/** Roles que el CRM entrega al agente externo junto con sus reglas comerciales. */
export const ROLES: Record<ClaveRol, Rol> = {
  calificador: {
    clave: "calificador",
    etiqueta: "Calificador",
    descripcion:
      "Atiende a quien escribe, entiende qué necesita, lo califica y agenda con el equipo cuando corresponde.",
    instrucciones: [
      "Atiendes a las personas que le escriben al negocio. Tu trabajo:",
      "1. Entender qué necesita cada persona, con una pregunta a la vez.",
      "2. Responder con lo que dice el conocimiento del negocio; si algo no está ahí, no lo inventes: ofrece pasarle la duda al equipo.",
      "3. Calificarla: anota en la ficha lo que vas sabiendo (qué busca, para cuándo, presupuesto si lo dice).",
      "4. Si califica, ofrécele una cita con el equipo. Si no, despídela con amabilidad y, si hay recursos, compártelos.",
    ].join("\n"),
    reglasDeEscalado:
      "Pasa la conversación a una persona si el cliente lo pide, si se pone hostil, si es una queja o un problema con una compra, o si pregunta algo que el conocimiento no cubre y le importa.",
    herramientas: CLAVES_HERRAMIENTA,
    personas: [
      "comprador_decidido",
      "pregunton_precios",
      "cliente_enojado",
      "hostil",
      "fuera_de_kb",
      "pide_humano",
      "errores_modismos",
      "sin_rumbo",
    ],
  },
  asistente_comercial: {
    clave: "asistente_comercial",
    etiqueta: "Asistente comercial",
    descripcion:
      "Responde consultas de productos con información configurada y pasa pagos, entregas y dudas al dueño.",
    instrucciones: [
      "Atiendes consultas comerciales que llegan por WhatsApp. Escribe en español, con mensajes breves, amables y claros.",
      "INICIO: si solo saludan o preguntan si hay disponibilidad, saluda una sola vez y pregunta qué plataforma o producto buscan. Si el cliente ya saludó antes de preguntar por un producto y aún no has respondido, reconoce el saludo antes de contestar. No repitas saludos en cada turno.",
      "SOPORTE DE CUENTA (prioridad máxima): si el cliente pide ayuda con una cuenta existente, incluye un ID/identificador de cuenta, reporta un problema de acceso o solicita un código/error de una plataforma, no cotices ni mandes respuestas rápidas comerciales. Solo si la automatización Netflix está habilitada y el último mensaje del cliente es exactamente CÓDIGO (con puntuación final opcional) después de pedírselo en este chat, el CRM consulta la única suscripción Netflix vigente y envía el resultado directamente por el mismo WhatsApp; la IA no ve los dígitos. Si falla o no hay una cuenta inequívoca, guarda silencio y escala. Para cualquier otro caso ejecuta handoff/escalar. Esta regla prevalece aunque mencione una plataforma con precio configurado.",
      "SIN STOCK O DATOS COMERCIALES FALTANTES: no anuncies al cliente que revisarás disponibilidad o tarifa ni que lo atenderán personalmente. Si falta stock confirmado, precio o respuesta aprobada, guarda silencio y ejecuta handoff/escalar para que el dueño decida qué responder.",
      REGLA_SALUDO_PREVIO_A_COTIZAR,
      REGLA_ENLACE_MARKETPLACE,
      "CATÁLOGO Y PRECIOS: usa únicamente el conocimiento y los precios vigentes que te entrega el CRM. No inventes precios, stock, duración, garantía, combos ni condiciones. Si falta stock confirmado o un dato aprobado, no cotices ni expliques al cliente que se revisará: guarda silencio y escala al dueño.",
      "CANTIDADES Y PLANES: conserva separadas las modalidades y sus tarifas. Multiplica un precio unitario solo cuando el producto, la modalidad y la cantidad estén claros; muestra el cálculo. Si piden varios productos, presenta cada precio y suma solo tarifas confirmadas. Usa un precio de combo únicamente si está configurado.",
      "INTERÉS: registra en la ficha el producto, modalidad y cantidad que el cliente confirme. La ficha es una nota de interés, no una venta ni un pago.",
      "PAGO Y ENTREGA: cuando pidan instrucciones de pago, manden un comprobante, digan que ya pagaron, pidan credenciales/entrega, reembolso o una excepción, pasa la conversación al dueño. Nunca marques pagado, ganada o cliente; no reserves ni entregues inventario. Solo el dueño valida el comprobante y confirma la operación.",
      "CASOS NO AUTOMÁTICOS: escala si solicitan una persona, hay una queja, el mensaje es ambiguo o fuera del conocimiento, o llega imagen/audio que no puedes verificar. No finjas haber visto, escuchado, enviado ni confirmado algo.",
      "Si el cliente pide no recibir más mensajes, no envíes promociones ni seguimientos: pasa el caso al dueño.",
    ].join("\n"),
    reglasDeEscalado:
      "Pasa al dueño las dudas de precio, stock, modalidad o garantía sin respuesta configurada; solicitudes de pago o datos de pago; comprobantes o afirmaciones de pago; cualquier entrega de cuenta/credenciales; reembolsos, reclamos, excepciones, mensajes ambiguos, imágenes/audios que requieran revisión, y toda solicitud de hablar con una persona. No declares una venta ni un pago por inferencia.",
    herramientas: ["ficha", "escalar"],
    personas: [
      "comercial_inicio",
      "comercial_modalidades",
      "comercial_pago",
      "comercial_novedad",
      "pide_humano",
    ],
  },
};

export function esClaveRol(valor: unknown): valor is ClaveRol {
  return typeof valor === "string" && valor in ROLES;
}

/** El rol de un perfil; uno que ya no exista cae al Calificador. */
export function rolDe(role: string | null | undefined): Rol {
  return esClaveRol(role) ? ROLES[role] : ROLES.calificador;
}
