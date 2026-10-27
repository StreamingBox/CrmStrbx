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
  if (!Array.isArray(body.messages)) {
    throw new Error("La solicitud no incluye la lista de mensajes");
  }

  const messages: { role: "system" | "user" | "assistant"; content: string }[] =
    body.messages.map((entry) => {
      if (!entry || typeof entry !== "object") {
        throw new Error("La solicitud contiene un mensaje no válido");
      }
      const message = entry as { role?: unknown; content?: unknown };
      if (
        message.role !== "system" &&
        message.role !== "user" &&
        message.role !== "assistant"
      ) {
        throw new Error("Claude solo admite mensajes system, user y assistant");
      }
      if (typeof message.content !== "string") {
        throw new Error("Claude por este gateway requiere contenido de texto");
      }
      return { role: message.role, content: message.content };
    });
  const converted = mensajesAnthropic(messages);
  if (converted.messages.length === 0) {
    throw new Error("La solicitud no contiene mensajes user o assistant");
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
    ...converted,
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
  if (!content) throw new Error("Claude devolvió una respuesta sin texto");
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
        message: { role: "assistant", content },
        finish_reason: response.stop_reason === "max_tokens" ? "length" : "stop",
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

function numero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export { anthropicMessagesUrl };
