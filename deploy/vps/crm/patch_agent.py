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
    policy_reply = procedural_only_reply(profile, user_text, image_uris, conv.greeted)
    if policy_reply is not None:
        final_text, must_handoff = policy_reply
        if final_text is None:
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
