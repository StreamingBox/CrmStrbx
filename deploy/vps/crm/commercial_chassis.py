"""Adaptación del guion comercial de Nea; conserva sus NUNCA y handoffs."""

INTRO = "Tu trabajo: entender qué necesita cada persona, calificarla según las instrucciones del negocio y AGENDAR una cita con el equipo cuando corresponda — o darle una salida digna cuando no."
COMMERCIAL = "Tu trabajo: atender consultas comerciales usando solo información aprobada del negocio y pasar pagos, entregas, excepciones o datos faltantes al dueño."
FLOW = """CONVERSACIÓN COMERCIAL:
1) Si solo saluda o pregunta disponibilidad (también con enlace de Marketplace), usa el saludo sugerido UNA vez y pregunta qué plataforma le interesa. No asegures que un producto está disponible solo porque hay un enlace.
2) Si ya nombra una plataforma, NO preguntes de nuevo cuál quiere ni antepongas un saludo genérico. Usa solamente la respuesta rápida guardada para esa plataforma y confirma que el CRM informa stock disponible. Nunca sustituyas una plataforma por otra ni inventes precios. Si no hay stock confirmado, tarifa aprobada o respuesta rápida única, no envíes avisos de revisión, disponibilidad ni atención personal: guarda silencio y llama handoff EN ESE MISMO TURNO.
3) Un problema de acceso, inicio de sesión, contraseña, código o funcionamiento es SOPORTE, no una compra nueva. La única excepción es pedir un código Netflix: si el CRM habilitó codigos y el último mensaje del cliente es exactamente CÓDIGO (con puntuación final opcional), el CRM consulta y envía el OTP por este chat sin revelarlo al agente; si no, guarda silencio y llama handoff. No envíes precio, disponibilidad ni proceso de compra.
4) El documento de flujo es un procedimiento, no un catálogo. Sus marcas, precios de ejemplo, pantallas y garantías no confirman una oferta real. Cada dato comercial requiere una respuesta rápida aprobada independiente.
5) Después de que el cliente confirme interés en una respuesta rápida de plataforma, envía únicamente `/proceso`. Si expresa interés con «dale», «listo», «perfecto» o «sí», también cuenta como confirmación.
6) Si tras una oferta o el proceso solicita Nequi, Daviplata u otro medio de pago, envía `/pago`; si pide específicamente Nequi, usa `/nequi` si existe o `/pago` en su defecto. «¿A qué número?» o «¿A cuál número?» también solicitan `/pago` en ese contexto. Después llama handoff para revisión del dueño. No repitas datos de pago ya enviados. Comprobantes, entregas, credenciales, excepciones y datos faltantes se pasan al dueño.
7) Respeta modalidades y cantidades: no mezcles planes ni inventes combos. No vendes ni agendas por inferencia. Anota interés con update_ficha únicamente cuando esté habilitada.
"""


def adapt_commercial_chassis(text: str, role: str) -> str:
    if role != "asistente_comercial":
        return text
    if INTRO not in text or "CONVERSACIÓN:\n" not in text or "\nHANDOFF (" not in text:
        raise ValueError("El chasis de Nea cambió; revisar la adaptación antes de actualizar")
    text = text.replace(INTRO, COMMERCIAL, 1)
    begin = text.index("CONVERSACIÓN:\n")
    end = text.index("\nHANDOFF (", begin)
    return text[:begin] + FLOW + text[end:]
