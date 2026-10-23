import type { ReactNode } from "react";
import { parseWhatsAppText, type WhatsAppTextPart } from "@/lib/whatsapp-format";

function renderParts(parts: WhatsAppTextPart[], keyPrefix: string): ReactNode[] {
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.type === "text") return <span key={key}>{part.text}</span>;
    if (part.type === "link") {
      return (
        <a key={key} href={part.href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
          {part.text}
        </a>
      );
    }

    const children = renderParts(part.children, key);
    if (part.type === "bold") return <strong key={key}>{children}</strong>;
    if (part.type === "italic") return <em key={key}>{children}</em>;
    if (part.type === "strike") return <del key={key}>{children}</del>;
    return (
      <code key={key} className="rounded bg-black/10 px-1 font-mono text-[0.95em]">
        {children}
      </code>
    );
  });
}

export function WhatsAppText({ text }: { text: string }) {
  return <>{renderParts(parseWhatsAppText(text), "whatsapp-text")}</>;
}
