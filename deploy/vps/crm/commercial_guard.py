"""La guía de procedimientos por sí sola nunca habilita una oferta comercial."""
import re
import unicodedata

START = "[GUIA_DE_PROCEDIMIENTO_COMERCIAL]"
END = "[/GUIA_DE_PROCEDIMIENTO_COMERCIAL]"
MARKETPLACE = re.compile(r"https?://(?:www\.|m\.)?facebook\.com/marketplace/item/[0-9]+/?(?:\?[^\s]*)?", re.I)
GREETINGS = re.compile(
    r"(?:(?:hola|buenas noches|buenas tardes|buenos dias|buen dia|buenas|"
    r"sigue estando disponible|sigue disponible|aun esta disponible|"
    r"todavia esta disponible|esta disponible)\s*)+"
)


def _normalized(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.casefold())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def procedural_only_reply(profile, text: str, images: list, greeted: bool):
    """None usa el agente normal; (texto, handoff) resuelve el piloto sin catálogo.

    Aplica solo a la guía marcada del CRM y cuando no hay otra entrada de
    conocimiento. No clasifica las tarifas del dueño ni afecta otros roles.
    Sin respuestas aprobadas, un saludo se permite y todo lo demás se escala.
    """
    kb = profile.kb_text or ""
    if profile.role != "asistente_comercial" or START not in kb:
        return None
    if kb.count(START) == 1 and kb.count(END) == 1 and kb.index(START) < kb.index(END):
        before, rest = kb.split(START, 1)
        _, after = rest.split(END, 1)
        if (before + after).strip():
            return None  # Hay conocimiento independiente: el agente lo consulta.
    cleaned = MARKETPLACE.sub(" ", text)
    greeting_only = not images and bool(GREETINGS.fullmatch(_normalized(cleaned)))
    if greeting_only:
        if greeted:
            return (None, False)  # No repetir el saludo ni inundar el chat.
        greeting = (profile.greeting or "").strip()
        if not greeting:
            greeting = f"Hola, soy {profile.agent_name}, el asistente virtual."
        if "plataforma" not in _normalized(greeting):
            greeting += "\n¿En qué plataforma tienes interés?"
        return (greeting, False)
    return ("El dueño revisará tu consulta y te confirmará la información por aquí.", True)
