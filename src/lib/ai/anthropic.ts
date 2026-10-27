import { anthropicMessagesUrl } from "@/lib/ai/presets";

export const ANTHROPIC_API_VERSION = "2023-06-01";

export function anthropicHeaders(token: string): HeadersInit {
  return {
    "x-api-key": token,
    "anthropic-version": ANTHROPIC_API_VERSION,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export function mensajesAnthropic(
  messages: { role: "system" | "user" | "assistant"; content: string }[]
): { system?: string; messages: { role: "user" | "assistant"; content: string }[] } {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .filter(Boolean)
    .join("\n\n");
  const conversation = messages
    .filter(
      (message): message is typeof message & { role: "user" | "assistant" } =>
        message.role !== "system"
    )
    .map(({ role, content }) => ({ role, content }));
  return {
    ...(system ? { system } : {}),
    messages: conversation,
  };
}

export function textoAnthropic(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const content = (value as { content?: unknown }).content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type: "text"; text: string } =>
        !!block &&
        typeof block === "object" &&
        (block as { type?: unknown }).type === "text" &&
        typeof (block as { text?: unknown }).text === "string"
    )
    .map((block) => block.text)
    .join("");
}

export function solicitudOpenAiAAnthropic(
  input: unknown,
  fallbackModel: string
): Record<string, unknown> {
  if (!input || typeof input !== "object") {
    throw new Error("El cuerpo de Chat Completions no es válido");
  }
  const body = input as Record<string, unknown>;
  if (body.stream === true) {
    throw new Error("El gateway Claude todavía no admite respuestas en streaming");
  }
  if (body.functions !== undefined || body.function_call !== undefined) {
    throw new Error("Usa tools y tool_choice para las funciones de Claude");
  }
  if (!Array.isArray(body.messages)) {
    throw new Error("La solicitud no incluye la lista de mensajes");
  }

  const messages: { role: "user" | "assistant"; content: Record<string, unknown>[] }[] = [];
  const system: string[] = [];
  const pending = new Set<string>();
  const seenCalls = new Set<string>();
  for (const entry of body.messages) {
    const message = objeto(entry, "La solicitud contiene un mensaje no válido");
    if (message.role === "system") {
      const blocks = bloquesDeContenido(message.content, false);
      system.push(...blocks.map((block) => String(block.text)));
      continue;
    }
    let role: "user" | "assistant";
    let blocks: Record<string, unknown>[];
    if (message.role === "tool") {
      const id = cadena(message.tool_call_id, "Falta tool_call_id en el resultado");
      if (!pending.delete(id)) throw new Error("Resultado sin llamada de herramienta pendiente");
      if (typeof message.content !== "string") throw new Error("El resultado de herramienta debe ser texto");
      role = "user";
      blocks = [{ type: "tool_result", tool_use_id: id, content: message.content }];
    } else {
      if (pending.size) throw new Error("Faltan resultados de las herramientas del asistente");
      if (message.role !== "user" && message.role !== "assistant") {
        throw new Error("Claude solo admite roles system, user, assistant y tool");
      }
      role = message.role;
      blocks = message.content == null && role === "assistant"
        ? [] : bloquesDeContenido(message.content, role === "user");
      if (message.tool_calls !== undefined) {
        if (role !== "assistant" || !Array.isArray(message.tool_calls)) {
          throw new Error("tool_calls debe ser una lista del asistente");
        }
        for (const call of message.tool_calls) {
          const tool = objeto(call, "Llamada de herramienta no válida");
          const fn = objeto(tool.function, "Falta la función de la herramienta");
          if (tool.type !== "function") throw new Error("Solo se admiten herramientas de función");
          const id = cadena(tool.id, "Falta el id de la herramienta");
          if (seenCalls.has(id)) throw new Error("Id de llamada de herramienta duplicado");
          seenCalls.add(id);
          pending.add(id);
          let args: unknown;
          try { args = JSON.parse(cadena(fn.arguments, "Faltan los argumentos JSON")); }
          catch { throw new Error("Los argumentos de la herramienta no son JSON válido"); }
          blocks.push({ type: "tool_use", id, name: cadena(fn.name, "Falta el nombre de la función"), input: objeto(args, "Los argumentos deben ser un objeto") });
        }
      }
      if (!blocks.length) throw new Error("El mensaje no contiene texto ni herramientas");
    }
    // Anthropic recibe todos los resultados paralelos en el mismo turno user.
    const last = messages.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else messages.push({ role, content: blocks });
  }
  if (pending.size) throw new Error("Faltan resultados de las herramientas del asistente");
  if (messages.length === 0) {
    throw new Error("La solicitud no contiene mensajes user o assistant");
  }

  let tools: Record<string, unknown>[] = [];
  if (body.tools !== undefined) {
    if (!Array.isArray(body.tools)) throw new Error("tools debe ser una lista");
    tools = body.tools.map((entry) => {
      const tool = objeto(entry, "Herramienta no válida");
      if (tool.type !== "function") throw new Error("Solo se admiten herramientas de función");
      const fn = objeto(tool.function, "Falta la función de la herramienta");
      const name = cadena(fn.name, "Falta el nombre de la función");
      // MWAPI rechaza algunas herramientas sin descripción con texto de error
      // dentro de un HTTP 200. OpenAI permite omitirla: completar ese metadato.
      return { name,
        description: typeof fn.description === "string" && fn.description.trim()
          ? fn.description : `Ejecuta la función ${name} con los parámetros de su esquema.`,
        input_schema: fn.parameters === undefined ? { type: "object", properties: {} }
          : objeto(fn.parameters, "Falta el esquema de la función") };
    });
  }
  let toolChoice: Record<string, unknown> | undefined;
  if (body.tool_choice !== undefined) {
    if (!tools.length) throw new Error("tool_choice requiere herramientas");
    if (body.tool_choice === "auto" || body.tool_choice === "none" || body.tool_choice === "required") {
      toolChoice = { type: body.tool_choice === "required" ? "any" : body.tool_choice };
    } else {
      const choice = objeto(body.tool_choice, "tool_choice no válido");
      const fn = objeto(choice.function, "Falta la función elegida");
      const name = cadena(fn.name, "Falta el nombre de la función elegida");
      if (choice.type !== "function" || !tools.some((tool) => tool.name === name)) {
        throw new Error("La función elegida no está en tools");
      }
      toolChoice = { type: "tool", name };
    }
  }
  if (tools.length && body.parallel_tool_calls === false && toolChoice?.type !== "none") {
    toolChoice = { ...(toolChoice ?? { type: "auto" }), disable_parallel_tool_use: true };
  }

  const model = typeof body.model === "string" && body.model.trim()
    ? body.model.trim()
    : fallbackModel;
  const maxTokens = body.max_tokens ?? body.max_completion_tokens ?? 4096;
  if (typeof maxTokens !== "number" || !Number.isInteger(maxTokens) || maxTokens < 1) {
    throw new Error("max_tokens debe ser un entero positivo");
  }

  return {
    model,
    max_tokens: maxTokens,
    ...(system.length ? { system: system.join("\n\n") } : {}),
    messages,
    ...(tools.length ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    ...(typeof body.temperature === "number" ? { temperature: body.temperature } : {}),
    ...(typeof body.top_p === "number" ? { top_p: body.top_p } : {}),
    ...(typeof body.stop === "string"
      ? { stop_sequences: [body.stop] }
      : Array.isArray(body.stop) && body.stop.every((value) => typeof value === "string")
        ? { stop_sequences: body.stop }
        : {}),
  };
}

export function respuestaAnthropicAOpenAi(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    throw new Error("Claude devolvió una respuesta no válida");
  }
  const response = value as {
    id?: unknown;
    model?: unknown;
    stop_reason?: unknown;
    usage?: { input_tokens?: unknown; output_tokens?: unknown };
  };
  const content = textoAnthropic(value);
  const rawContent = (value as { content?: unknown }).content;
  const toolCalls = Array.isArray(rawContent) ? rawContent.filter((block) =>
    block && typeof block === "object" && block.type === "tool_use"
  ).map((block: Record<string, unknown>) => ({
    id: cadena(block.id, "Claude devolvió una herramienta sin id"),
    type: "function",
    function: {
      name: cadena(block.name, "Claude devolvió una herramienta sin nombre"),
      arguments: JSON.stringify(objeto(block.input, "Claude devolvió argumentos no válidos")),
    },
  })) : [];
  if (!content && !toolCalls.length) throw new Error("Claude devolvió una respuesta sin texto ni herramientas");
  if (response.stop_reason === "tool_use" && !toolCalls.length) throw new Error("Claude no incluyó las herramientas solicitadas");
  if (response.stop_reason === "max_tokens" && toolCalls.length) throw new Error("Claude truncó la llamada de herramienta; no se ejecutará");
  const promptTokens = numero(response.usage?.input_tokens);
  const completionTokens = numero(response.usage?.output_tokens);
  return {
    id: typeof response.id === "string" ? response.id : "claude-response",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: typeof response.model === "string" ? response.model : "",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: content || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
        finish_reason: response.stop_reason === "max_tokens" ? "length" : toolCalls.length ? "tool_calls" : "stop",
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

function objeto(value: unknown, error: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(error);
  return value as Record<string, unknown>;
}

function cadena(value: unknown, error: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(error);
  return value;
}

/** Texto e imagen; audio desconocido se rechaza para evitar una transcripción inventada. */
function bloquesDeContenido(content: unknown, allowImage: boolean): Record<string, unknown>[] {
  if (typeof content === "string") return content ? [{ type: "text", text: content }] : [];
  if (!Array.isArray(content)) throw new Error("Contenido de mensaje no compatible con Claude");
  return content.map((part) => {
    const block = objeto(part, "Bloque de contenido no válido");
    if (block.type === "text") return { type: "text", text: cadena(block.text, "Falta el texto") };
    if (block.type === "image_url" && allowImage) {
      const url = cadena(objeto(block.image_url, "Falta image_url").url, "Falta la URL de la imagen");
      const data = /^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(url);
      if (data) return { type: "image", source: { type: "base64", media_type: data[1], data: data[2] } };
      if (/^https?:\/\//.test(url)) return { type: "image", source: { type: "url", url } };
      throw new Error("La imagen requiere una URL http(s) o datos base64 de imagen");
    }
    throw new Error("Claude por MWAPI admite texto, imágenes y herramientas; este tipo de contenido requiere otro adaptador");
  });
}

function numero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export { anthropicMessagesUrl };
