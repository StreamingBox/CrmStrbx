"""Conectar la adaptación a la versión fijada de Nea, fallando si cambia."""
from pathlib import Path

source = Path("/app/app/prompt.py")
text = source.read_text(encoding="utf-8")
needle = "    return text\n\n\ndef _business_block"
if text.count(needle) != 1:
    raise SystemExit("El punto de extensión de Nea cambió; revisar antes de construir")
replacement = "    from app.commercial_chassis import adapt_commercial_chassis\n    return adapt_commercial_chassis(text, profile.role)\n\n\ndef _business_block"
first_contact = "    if not conv.greeted:\n"
if text.count(first_contact) != 1:
    raise SystemExit("La regla de primer contacto de Nea cambió; revisar la adaptación")
text = text.replace(first_contact, '    if not conv.greeted and profile.role != "asistente_comercial":\n', 1)
source.write_text(text.replace(needle, replacement, 1), encoding="utf-8")

# Pasar las respuestas rápidas aprobadas al motor determinista sin incluirlas
# en el prompt ni cobrar tokens por repetirlas.
profile = Path("/app/app/profile.py")
text = profile.read_text(encoding="utf-8")
field_anchor = "    llm_model: str | None = None\n"
if text.count(field_anchor) != 1:
    raise SystemExit("El modelo de perfil de Nea cambió; revisar quick replies")
text = text.replace(
    field_anchor,
    field_anchor + "    quick_replies: list[dict[str, str]] = field(default_factory=list)\n"
    "    learning_rules: list[dict[str, Any]] = field(default_factory=list)\n"
    "    platform_prices: list[dict[str, Any]] = field(default_factory=list)\n",
    1,
)
payload_anchor = "        tools=_herramientas(prof.get(\"tools\")),\n        **_ia(payload.get(\"llm\")),\n"
if text.count(payload_anchor) != 1:
    raise SystemExit("El parser de perfil de Nea cambió; revisar quick replies")
text = text.replace(
    payload_anchor,
    "        tools=_herramientas(prof.get(\"tools\")),\n"
    "        quick_replies=_quick_replies(payload.get(\"quickReplies\")),\n"
    "        learning_rules=_learning_rules(payload.get(\"learningRules\")),\n"
    "        platform_prices=_platform_prices(payload.get(\"platformPrices\")),\n"
    "        **_ia(payload.get(\"llm\")),\n",
    1,
)
helper_anchor = "\ndef _ia(valor: Any) -> dict[str, str | None]:\n"
if text.count(helper_anchor) != 1:
    raise SystemExit("El parser de perfil de Nea cambió; no pude añadir su filtro")
helper = '''
def _platform_prices(valor: Any) -> list[dict[str, Any]]:
    from app.commercial_guard import catalog_entries
    return catalog_entries(valor)

def _learning_rules(valor: Any) -> list[dict[str, Any]]:
    """Solo conserva reglas aprobadas con frases y acciones cerradas."""
    if not isinstance(valor, list):
        return []
    reglas: list[dict[str, Any]] = []
    for item in valor[:100]:
        if not isinstance(item, dict):
            continue
        triggers, action = item.get("triggerPhrases"), item.get("action")
        shortcut = item.get("quickReplyShortcut")
        if not isinstance(triggers, list) or action not in {"handoff", "quick_reply"}:
            continue
        if action == "quick_reply" and not isinstance(shortcut, str):
            continue
        valid = [phrase.strip() for phrase in triggers[:5] if isinstance(phrase, str) and len(phrase.strip()) >= 4]
        if valid:
            reglas.append({"triggerPhrases": valid, "action": action, "quickReplyShortcut": shortcut})
    return reglas

def _quick_replies(valor: Any) -> list[dict[str, str]]:
    """Acepta solo atajos y textos completos, nunca valores parciales."""
    if not isinstance(valor, list):
        return []
    respuestas: list[dict[str, str]] = []
    for item in valor:
        if not isinstance(item, dict):
            continue
        shortcut, body = item.get("shortcut"), item.get("body")
        if isinstance(shortcut, str) and shortcut.strip() and isinstance(body, str) and body.strip():
            respuestas.append({"shortcut": shortcut.strip(), "body": body.strip()})
    return respuestas

'''
text = text.replace(helper_anchor, "\n" + helper + "def _ia(valor: Any) -> dict[str, str | None]:\n", 1)
profile.write_text(text, encoding="utf-8")

# Una cotización comercial consulta el catálogo en cada turno. Ante un fallo
# del CRM no se reutilizan tarifas antiguas ni plantillas comerciales cacheadas.
text = profile.read_text(encoding="utf-8")
text = text.replace("from dataclasses import dataclass, field", "from dataclasses import dataclass, field, replace", 1)
cache_anchor = "if self._cached is not None and not self._cached.cloud and (now - self._fetched_at) < self._ttl:"
if text.count(cache_anchor) != 1:
    raise SystemExit("La caché de perfil de Nea cambió; revisar tarifas actuales")
text = text.replace(cache_anchor, 'if self._cached is not None and self._cached.role != "asistente_comercial" and not self._cached.cloud and (now - self._fetched_at) < self._ttl:', 1)
fallback_anchor = "        if self._cached is not None:\n            self._fetched_at = now  # no martillar al CRM caído en cada turno\n            return self._cached"
if text.count(fallback_anchor) != 1:
    raise SystemExit("El fallback de perfil de Nea cambió; revisar tarifas antiguas")
text = text.replace(fallback_anchor, fallback_anchor.replace("            return self._cached", '            if self._cached.role == "asistente_comercial":\n                return replace(self._cached, quick_replies=[], platform_prices=[])\n            return self._cached'), 1)
compile(text, str(profile), "exec")
profile.write_text(text, encoding="utf-8")

turn = Path("/app/app/turn.py")
text = turn.read_text(encoding="utf-8")
begin = "    try:\n        final_text = await _tool_loop(ctx, messages, runtime)\n"
end = "\n    # Última red antes de enviar:"
if text.count(begin) != 1 or text.count(end) != 1:
    raise SystemExit("El ciclo de respuesta de Nea cambió; revisar el control comercial")
start = text.index(begin)
finish = text.index(end, start)
original = text[start:finish]
guard = '''    from app.commercial_guard import procedural_only_reply
    policy_reply = procedural_only_reply(profile, user_text, image_uris, conv.greeted, history)
    if policy_reply is not None:
        final_text, must_handoff = policy_reply
        if final_text is None and not must_handoff:
            return
        if must_handoff:
            runtime.handoff_reason = "modelo"
    else:
'''
text = text[:start] + guard + "".join("    " + line if line.strip() else line for line in original.splitlines(keepends=True)) + text[finish:]
check = "    motivo = _respuesta_invalida(final_text, previos)"
if text.count(check) != 1:
    raise SystemExit("La comprobación de respuestas de Nea cambió; revisar el control")
text = text.replace(check, "    motivo = None if policy_reply is not None else _respuesta_invalida(final_text, previos)", 1)
compile(text, str(turn), "exec")
turn.write_text(text, encoding="utf-8")
