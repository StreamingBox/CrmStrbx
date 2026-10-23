import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ConversationDto } from "@/lib/types";
import { ConversationContextMenu } from "@/components/inbox/conversation-context-menu";

function renderMenu(isGroup: boolean) {
  const conversation = {
    id: "conversation-1",
    channel: "whatsapp",
    contact: { id: "contact-1", name: "Cliente de prueba", isGroup },
    tags: [],
  } as unknown as ConversationDto;

  return renderToStaticMarkup(
    React.createElement(ConversationContextMenu, {
      conversation,
      x: 20,
      y: 20,
      canDelete: true,
      onClose: vi.fn(),
      onAction: vi.fn(async () => null),
      onDelete: vi.fn(),
      onTagsChanged: vi.fn(),
    })
  );
}

describe("menú contextual de conversaciones", () => {
  it("expone las acciones de chat y organización desde la lista", () => {
    const html = renderMenu(false);

    expect(html).toContain('role="menu"');
    for (const label of [
      "Añadir a contactos",
      "Archivar chat",
      "Silenciar notificaciones",
      "Fijar chat",
      "Marcar como no leído",
      "Añadir a Favoritos",
      "Añadir a una lista",
      "Bloquear",
      "Vaciar chat…",
      "Eliminar chat…",
    ]) {
      expect(html).toContain(label);
    }
  });

  it("permite elegir acciones mientras consulta el estado de WhatsApp", () => {
    const html = renderMenu(false);

    expect(html).toContain("Consultando WhatsApp Web");
    for (const label of ["Archivar chat", "Añadir a Favoritos"]) {
      const labelIndex = html.indexOf(label);
      const buttonStart = html.lastIndexOf("<button", labelIndex);
      const buttonEnd = html.indexOf("</button>", labelIndex);
      expect(buttonStart).toBeGreaterThanOrEqual(0);
      expect(html.slice(buttonStart, buttonEnd)).not.toMatch(/\sdisabled(?:=|\s|>)/u);
    }
  });

  it("no muestra acciones exclusivas de contactos individuales en grupos", () => {
    const html = renderMenu(true);

    expect(html).not.toContain("Añadir a contactos");
    expect(html).not.toContain("Bloquear");
    expect(html).toContain("Archivar chat");
    expect(html).toContain("Silenciar notificaciones");
  });
});
