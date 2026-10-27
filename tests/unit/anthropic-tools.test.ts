import { describe, expect, it } from "vitest";
import { respuestaAnthropicAOpenAi, solicitudOpenAiAAnthropic } from "@/lib/ai/anthropic";

const tool = { type: "function", function: { name: "handoff", description: "Pasa a una persona", parameters: { type: "object", properties: { reason: { type: "string" } } } } };
const call = { id: "toolu_1", type: "function", function: { name: "handoff", arguments: '{"reason":"humano"}' } };

describe("Ciclo de herramientas Claude para el agente externo", () => {
  it("conserva las herramientas, llamadas sin texto y sus resultados", () => {
    const result = solicitudOpenAiAAnthropic({ model: "claude-test", tools: [tool], tool_choice: "auto", messages: [
      { role: "system", content: "Sigue las reglas" },
      { role: "user", content: "Quiero una persona" },
      { role: "assistant", content: null, tool_calls: [call] },
      { role: "tool", tool_call_id: "toolu_1", content: '{"ok":true}' },
    ] }, "fallback");
    expect(result).toMatchObject({ system: "Sigue las reglas", tools: [{ name: "handoff", input_schema: tool.function.parameters }], tool_choice: { type: "auto" }, messages: [
      { role: "user", content: [{ type: "text", text: "Quiero una persona" }] },
      { role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "handoff", input: { reason: "humano" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: '{"ok":true}' }] },
    ] });
  });

  it("devuelve llamadas de función incluso cuando Claude no produce texto", () => {
    const response = respuestaAnthropicAOpenAi({ id: "reply", stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_1", name: "handoff", input: { reason: "humano" } }], usage: { input_tokens: 10, output_tokens: 4 } });
    expect(response).toMatchObject({ choices: [{ message: { content: null, tool_calls: [call] }, finish_reason: "tool_calls" }], usage: { total_tokens: 14 } });
  });

  it("agrupa resultados de llamadas paralelas antes de seguir conversando", () => {
    const result = solicitudOpenAiAAnthropic({ messages: [
      { role: "user", content: "Consulta" },
      { role: "assistant", content: "Reviso", tool_calls: [call, { ...call, id: "toolu_2" }] },
      { role: "tool", tool_call_id: "toolu_1", content: "uno" },
      { role: "tool", tool_call_id: "toolu_2", content: "dos" },
    ] }, "model");
    expect(result.messages).toHaveLength(3);
    expect((result.messages as { content: unknown[] }[])[2]?.content).toHaveLength(2);
  });

  it("completa la descripción opcional que exige el gateway MWAPI", () => {
    const result = solicitudOpenAiAAnthropic({ messages: [{ role: "user", content: "Hola" }], tools: [{ type: "function", function: { name: "confirmar" } }] }, "m");
    expect(result.tools).toEqual([{ name: "confirmar", description: "Ejecuta la función confirmar con los parámetros de su esquema.", input_schema: { type: "object", properties: {} } }]);
  });

  it("rechaza argumentos inválidos y resultados huérfanos o faltantes", () => {
    expect(() => solicitudOpenAiAAnthropic({ messages: [{ role: "assistant", content: null, tool_calls: [call] }] }, "m")).toThrow(/Faltan resultados/);
    expect(() => solicitudOpenAiAAnthropic({ messages: [{ role: "tool", tool_call_id: "missing", content: "ok" }] }, "m")).toThrow(/sin llamada/);
    expect(() => solicitudOpenAiAAnthropic({ messages: [{ role: "assistant", content: null, tool_calls: [{ ...call, function: { ...call.function, arguments: "bad" } }] }] }, "m")).toThrow(/JSON/);
    expect(() => respuestaAnthropicAOpenAi({ stop_reason: "max_tokens", content: [{ type: "tool_use", id: "truncated", name: "handoff", input: {} }] })).toThrow(/truncó/);
  });

  it("traduce imágenes sin ignorar modalidades no compatibles", () => {
    const result = solicitudOpenAiAAnthropic({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,YWJj" } }] }] }, "m");
    expect(result.messages).toEqual([{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "YWJj" } }] }]);
    expect(() => solicitudOpenAiAAnthropic({ messages: [{ role: "user", content: [{ type: "input_audio", input_audio: {} }] }] }, "m")).toThrow(/tipo de contenido/);
  });
});
