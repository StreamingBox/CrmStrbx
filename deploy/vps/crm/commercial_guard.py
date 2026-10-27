"""Flujo comercial determinista con respuestas rápidas aprobadas del CRM."""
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
NETFLIX = re.compile(r"\bnetflix\b")
OTHER_PLATFORM = re.compile(
    r"\b(?:spotify|prime|amazon|disney|hbo|max|paramount|crunchyroll|youtube|"
    r"apple tv|iptv|canva|capcut|chatgpt|notion|directv|directv go)\b"
)
INTEREST = re.compile(
    r"\b(?:me interesa|estoy interesad[oa]|si me interesa|quiero comprar|"
    r"lo quiero|me sirve|de una|hagale)\b"
)
PAID = re.compile(
    r"\b(?:ya (?:te )?pague|te pague|pague|pago realizado|ya consigne|te consigne|transferi)\b"
)
DAVIPLATA_PAYMENT_INTENT = re.compile(
    r"\b(?:te voy a pagar|voy a pagar|voy a pagarte|te pago|pago|pagar|pagare|voy a hacer el pago)"
    r"\s+(?:por|con|en)\s+daviplata\b"
)
PAYMENT_REQUEST = re.compile(
    r"\b(?:nequi|medio de pago|medios de pago|forma de pago|formas de pago|"
    r"metodo de pago|metodos de pago|datos de pago|como pago|donde pago|"
    r"regalame el pago|regalame el nequi|mandame el nequi|pasame el nequi|"
    r"envia(?:me)? el nequi|envia(?:me)? los medios de pago|"
    r"dame los medios de pago)\b"
)


def _normalized(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.casefold())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def _history_value(item, key: str):
    if isinstance(item, dict):
        return item.get(key)
    return getattr(item, key, None)


def _last_assistant(history) -> str:
    for item in reversed(history or []):
        if _history_value(item, "role") == "assistant":
            content = _history_value(item, "content")
            return content if isinstance(content, str) else ""
    return ""


def _user_messages_after_last_assistant(history) -> int:
    """Cuenta respuestas desde la última pregunta del agente, incluida la actual."""
    count = 0
    for item in reversed(history or []):
        role = _history_value(item, "role")
        if role == "assistant":
            break
        if role == "user":
            count += 1
    return count


def _quick_replies(profile):
    entries = getattr(profile, "quick_replies", []) or []
    return [
        (_normalized(str(item.get("shortcut", "")).lstrip("/")), item.get("body"))
        for item in entries
        if isinstance(item, dict)
        and isinstance(item.get("shortcut"), str)
        and isinstance(item.get("body"), str)
        and item["body"].strip()
    ]


def _find_reply(profile, kind: str, text: str = ""):
    entries = _quick_replies(profile)
    if kind == "netflix":
        exact_names = {"netflix", "respuesta netflix", "precio netflix", "info netflix"}
        exact = [body for shortcut, body in entries if shortcut in exact_names]
        candidates = exact or [
            body for shortcut, body in entries
            if "netflix" in shortcut and not any(word in shortcut for word in ("proceso", "pago", "nequi"))
        ]
    elif kind == "proceso":
        names = {"proceso", "proceso de compra"}
        candidates = [body for shortcut, body in entries if shortcut in names]
        if not candidates:
            candidates = [body for shortcut, body in entries if "proceso" in shortcut]
    elif kind == "nequi":
        names = {"nequi", "pago nequi", "nequi pago"}
        candidates = [body for shortcut, body in entries if shortcut in names]
        if not candidates:
            candidates = [body for shortcut, body in entries if "nequi" in shortcut]
    else:
        names = {
            "pago", "pagos", "medio de pago", "medios de pago", "forma de pago",
            "medios pago", "formas de pago", "metodo de pago", "metodos de pago", "datos de pago",
        }
        candidates = [body for shortcut, body in entries if shortcut in names]
        if not candidates:
            candidates = [
                body for shortcut, body in entries
                if "pago" in shortcut and "nequi" not in shortcut and "proceso" not in shortcut
            ]
    # No elegir una plantilla al azar cuando hay varias respuestas candidatas.
    return candidates[0].strip() if len(candidates) == 1 else None


def _same_message(left: str, right: str | None) -> bool:
    return bool(right and _normalized(left) == _normalized(right))


def procedural_only_reply(profile, text: str, images: list, greeted: bool, history=None):
    """Devuelve (texto, handoff) en el piloto; None deja el flujo normal.

    La guía procedimental sola no autoriza respuestas abiertas. Las ramas
    reconocidas mandan únicamente cuerpos de respuestas rápidas del CRM.
    Cualquier otra solicitud queda en silencio y se entrega al dueño.
    """
    kb = profile.kb_text or ""
    if profile.role != "asistente_comercial" or START not in kb:
        return None
    if kb.count(START) != 1 or kb.count(END) != 1 or kb.index(START) > kb.index(END):
        return (None, True)  # Guía incompleta: nunca habilitar una respuesta abierta.

    if images:
        return (None, True)

    cleaned = MARKETPLACE.sub(" ", text)
    greeting_only = bool(GREETINGS.fullmatch(_normalized(cleaned)))
    if greeting_only:
        if greeted:
            return (None, False)
        greeting = (profile.greeting or "").strip()
        if not greeting:
            greeting = f"Hola, soy {profile.agent_name}, el asistente virtual."
        if "plataforma" not in _normalized(greeting):
            greeting += "\n¿En qué plataforma tienes interés?"
        return (greeting, False)

    last = _last_assistant(history)
    netflix_reply = _find_reply(profile, "netflix")
    process_reply = _find_reply(profile, "proceso")
    last_is_netflix = _same_message(last, netflix_reply)
    last_is_process = _same_message(last, process_reply)

    normalized_text = _normalized(text)
    requests_payment = (
        PAYMENT_REQUEST.search(normalized_text)
        or DAVIPLATA_PAYMENT_INTENT.search(normalized_text)
    )
    if requests_payment and not PAID.search(normalized_text):
        if last_is_netflix or last_is_process:
            payment_reply = (
                _find_reply(profile, "nequi") or _find_reply(profile, "pago")
                if "nequi" in _normalized(text)
                else _find_reply(profile, "pago")
            )
            return (payment_reply, True)
        return (None, True)

    if last_is_netflix:
        if INTEREST.search(_normalized(text)):
            return (process_reply, process_reply is None)
        return (None, True)

    platform_was_requested = "plataforma" in _normalized(last) and any(
        word in _normalized(last) for word in ("interes", "buscas", "buscando")
    )
    refuses_netflix = re.search(r"\bno\s+(?:quiero|busco|me interesa|es)\s+netflix\b", normalized_text)
    if (
        (platform_was_requested or not greeted)
        and NETFLIX.search(normalized_text)
        and not OTHER_PLATFORM.search(normalized_text)
        and not refuses_netflix
    ):
        return (netflix_reply, netflix_reply is None)

    # Una respuesta que no se reconoce (por ejemplo, una errata como
    # «metflix») queda en silencio y permite una corrección del cliente.
    # Una plataforma conocida distinta de Netflix sí pasa al dueño de inmediato.
    if (
        platform_was_requested
        and not OTHER_PLATFORM.search(normalized_text)
        and not refuses_netflix
        and _user_messages_after_last_assistant(history) <= 1
    ):
        return (None, False)

    return (None, True)
