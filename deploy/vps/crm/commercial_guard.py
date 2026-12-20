"""Flujo comercial determinista con respuestas rápidas aprobadas del CRM."""
import re
import unicodedata

START = "[GUIA_DE_PROCEDIMIENTO_COMERCIAL]"
END = "[/GUIA_DE_PROCEDIMIENTO_COMERCIAL]"
SHORTCUT_OR_URL = re.compile(
    r"(?:^|\s)/(?:proceso|pago|nequi|saludo|netflix|disney|prime|spotify|"
    r"max|paramount|crunchyroll|youtube|apple_tv|iptv|canva|capcut|chatgpt|"
    r"notion|directv|gemini)\b",
    re.I,
)
INTERNAL_HANDOFF_ANNOUNCEMENT = re.compile(
    r"\b(?:te\s+)?(?:(?:lo|la|se\s+lo)\s+)?(?:(?:voy|vamos)\s+a\s+)?"
    r"(?:paso|pasa|pasar|pasamos|derivo|deriva|derivar|escalo|escala|escalar|"
    r"transfiero|transferir|comunico|contacto|pongo|ponemos|reporto|reportar|"
    r"canalizo|canalizar|remito|remitir|envio|enviar)\b.{0,80}\b"
    r"(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b|"
    r"\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b.{0,80}\b"
    r"(?:te\s+)?(?:(?:va|van|vaya|vayan)\s+a\s+)?"
    r"(?:atendera|atender|ayudara|ayudar|contactara|contactar|escribira|escribir|"
    r"llamara|llamar|resolvera|resolver|revisara|revisar|respondera|responder|"
    r"se\s+pondra\s+en\s+contacto|se\s+comunicara)\b|"
    r"\b(?:voy|vamos)\s+a\s+(?:revisar|validar|consultar|confirmar|verificar)\b"
    r".{0,60}\b(?:con|al|a)\s+(?:el\s+)?"
    r"(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b|"
    r"\b(?:lo|la|tu\s+caso|tu\s+solicitud)\s+(?:voy\s+a\s+)?"
    r"(?:revisar|validar|consultar|confirmar)\b.{0,60}\b"
    r"(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b",
    re.I,
)
INTERNAL_NOTE_OR_REVIEW = re.compile(
    r"\b(?:lo|la|eso|tu caso|tu solicitud)\s+(?:dejo|deje|dejamos|dejan|"
    r"anoto|anote|anotamos|registro|registre|registramos)\b.{0,120}\b"
    r"(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b|"
    r"\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b"
    r".{0,80}\b(?:lo\s+)?(?:revise|revisar|verifique|verificar|valide|validar|"
    r"resuelva|resolver|atienda|atender|mire|mirar|analice|analizar)\b|"
    r"\b(?:dejo|deje|dejamos|anoto|anote|registre|registramos)\b.{0,100}\b"
    r"(?:anotado|registrado|nota)\b.{0,100}\b(?:para que|al|a)\b.{0,60}\b"
    r"(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b",
    re.I,
)


def _normalizar_texto(texto: str) -> str:
    normalizado = unicodedata.normalize("NFKD", texto.casefold())
    return "".join(caracter for caracter in normalizado if not unicodedata.combining(caracter))


def has_internal_shortcut(texto: str) -> bool:
    """Un atajo del catálogo como /proceso nunca se manda como texto libre."""
    sin_urls = re.sub(r"https?://\S+", "", texto, flags=re.I)
    return bool(SHORTCUT_OR_URL.search(sin_urls))


def has_internal_handoff_announcement(texto: str) -> bool:
    """Detecta promesas al cliente sobre un handoff que solo debe ocurrir en CRM."""
    normalized = _normalizar_texto(texto)
    return bool(
        INTERNAL_HANDOFF_ANNOUNCEMENT.search(normalized)
        or INTERNAL_NOTE_OR_REVIEW.search(normalized)
    )


UNCONFIRMED_COMMERCIAL_CORRECTION = re.compile(
    r"\bno (?:te )?puedo (?:confirmar|asegurar|garantizar|validar)\b.{0,160}\b"
    r"(?:precio|valor|tarifa|garantia|disponibilidad|stock|oferta|producto)\b|"
    r"\bno (?:lo|la|los|las) tomes? como (?:valido|validos|confirmado|confirmados)\b|"
    r"\bno puedo darte (?:el )?(?:proceso|precio|valor|garantia|disponibilidad)\b|"
    r"\b(?:quiero|debo) corregir (?:mi )?(?:mensaje|respuesta|oferta) anterior\b"
)


def has_unconfirmed_commercial_correction(texto: str) -> bool:
    """Una retractación comercial es un handoff interno, nunca texto al cliente."""
    return bool(UNCONFIRMED_COMMERCIAL_CORRECTION.search(_normalizar_texto(texto)))


MARKETPLACE = re.compile(r"https?://(?:www\.|m\.)?facebook\.com/marketplace/item/[0-9]+/?(?:\?[^\s]*)?", re.I)
GREETINGS = re.compile(
    r"(?:(?:hola|buenas noches|buenas tardes|buenos dias|buen dia|buenas|"
    r"sigue estando disponible|sigue disponible|aun esta disponible|"
    r"todavia esta disponible|esta disponible)\s*)+"
)
GENERAL_INQUIRY = re.compile(
    r"(?:(?:hola|buenas noches|buenas tardes|buenos dias|buen dia|buenas)\s+)*"
    r"(?:informacion|me das informacion|me regalas informacion|quiero informacion|"
    r"quisiera informacion|para (?:una )?pantalla|quiero (?:una )?(?:pantalla|cuenta)|"
    r"quisiera (?:una )?(?:pantalla|cuenta)|quiero comprar (?:una )?(?:pantalla|cuenta))"
    r"(?: por favor| porfa)?"
)
PLATFORM_CATALOG = {
    "netflix": (("netflix",), ("netflix", "respuesta netflix", "precio netflix", "info netflix")),
    "disney": (
        ("disney plus", "disney"),
        ("disney", "disney plus", "respuesta disney", "precio disney", "info disney"),
    ),
    "prime": (
        ("amazon prime video", "prime video", "amazon prime", "prime", "amazon"),
        ("prime", "prime video", "amazon prime", "amazon prime video", "respuesta prime", "precio prime", "info prime"),
    ),
    "spotify": (("spotify",), ("spotify", "respuesta spotify", "precio spotify", "info spotify")),
    "max": (
        ("hbo max", "hbomax", "hbo", "max"),
        ("hbo max", "hbo", "max", "respuesta max", "precio max", "info max"),
    ),
    "paramount": (
        ("paramount plus", "paramount"),
        ("paramount", "paramount plus", "respuesta paramount", "precio paramount", "info paramount"),
    ),
    "crunchyroll": (("crunchyroll",), ("crunchyroll",)),
    "youtube": (("youtube music", "youtube"), ("youtube", "youtube music")),
    "apple_tv": (("apple tv",), ("apple tv", "appletv")),
    "iptv": (("iptv",), ("iptv",)),
    "canva": (("canva",), ("canva",)),
    "capcut": (("capcut",), ("capcut",)),
    "chatgpt": (("chatgpt", "chat gpt", "gpt plus"), ("chatgpt",)),
    "notion": (("notion",), ("notion",)),
    "directv": (("directv go", "directv"), ("directv go", "directv", "directv con win")),
    "gemini": (("google gemini", "gemini"), ("gemini", "link gemini")),
}
PLATFORM_TYPOS = {
    # Errores frecuentes al escribir el nombre en el chat de WhatsApp.
    "netflix": ("neflix", "netlix", "netflx", "netfilx", "netflis", "neflitx"),
    "disney": ("disnet",),
    "spotify": ("spoty",),
    "paramount": ("paramoun",),
    "prime": ("primevideo",),
    "crunchyroll": ("cronyiroll",),
}
SPOTIFY_AVAILABILITY_QUESTION = re.compile(
    r"\b(?:tiene|tienes|tienen|tenemos|hay|manejas|manejan|vendes|venden|"
    r"consigues|consiguen|ofreces|ofrecen|disponible|disponibilidad)\b"
)
PLATFORM_NAMES = {
    "netflix": "Netflix", "disney": "Disney", "prime": "Prime Video",
    "spotify": "Spotify", "max": "HBO/Max", "paramount": "Paramount",
    "crunchyroll": "Crunchyroll", "youtube": "YouTube", "apple_tv": "Apple TV",
    "iptv": "IPTV", "canva": "Canva", "capcut": "CapCut", "chatgpt": "ChatGPT",
    "notion": "Notion", "directv": "DirecTV", "gemini": "Gemini",
}
POST_SALE = re.compile(
    r"\b(?:te compre|te compramos|cuenta que (?:te )?compre|pantalla que (?:te )?compre|"
    r"mi cuenta|mi pantalla|mi perfil|ya tengo (?:una )?(?:cuenta|pantalla))\b"
)
MANUAL_COMMERCE = re.compile(
    r"\b(?:para revender|quiero revender|soy revendedor(?:a)?|al por mayor|"
    r"(?:el )?anuncio (?:decia|dice))\b"
)
NEW_PURCHASE = re.compile(r"\b(?:quiero|quisiera|deseo|necesito|me gustaria) (?:comprar|adquirir|otra cuenta|otra pantalla)|\b(?:vendes|venden|vendeme) otra\b")
RENEWAL = re.compile(r"\b(?:renovar|renovacion|reactivar|reactivacion|activar de nuevo|para cancelar el mes|pagar el mes|se (?:me )?vence|ya vencio)\b")
ALTERNATIVES = re.compile(r"\b(?:aparte de|a parte de|ademas de esas|ademas de esos|excepto|otras plataformas|otras pantallas|que mas (?:plataformas|pantallas|cuentas))\b")
DISNEY_STANDARD_REQUEST = re.compile(r"\b(?:disney(?:\s+plus)?\s+(?:estandar|standard|basic[oa]?|sin\s+(?:el\s+)?espn)|(?:estandar|standard|basic[oa]?)\s+(?:de\s+)?disney(?:\s+plus)?|sin\s+(?:el\s+)?espn\s+(?:de\s+)?disney(?:\s+plus)?)\b")
DISNEY_WITH_ESPN_REQUEST = re.compile(r"\bdisney(?:\s*\+|\s+plus)?\s+(?:con(?:\s+el)?|incluye|incluido|incluida|trae|tiene)\s+espn\b")
DISNEY_PREMIUM_REQUEST = re.compile(r"\bdisney(?:\s*\+|\s+plus)?\s+premium\b")
ACCOUNT_PROBLEM = re.compile(
    r"\b(?:problema|problemas|probemos|inconveniente|inconvenientes|bloquead[oa]|"
    r"perdi (?:la )?informacion|no (?:tengo|encuentro) (?:el usuario|la contrasena)|"
    r"no (?:me )?(?:esta funcionando|quiere coger|quiere cojer))\b"
)
SUPPORT_ISSUE = re.compile(
    r"\b(?:no puedo entrar|no puedo dentrar|no puedo dentral|no pude entrar|"
    r"no pude dentrar|no puedo ingresar|no pude ingresar|no me deja entrar|"
    r"no me deja ingresar|no puedo acceder|no pude acceder|no funciona|no sirve|"
    r"no abre|no carga|no ingresa|no entra|no quiere servir|no me deja|"
    r"no (?:tengo|tenemos) servicio|no (?:me )?da inicio|(?:esta |plataforma )?desactivad[oa]|"
    r"(?:ya )?no (?:tengo|tenemos) (?:acceso|entrada)|"
    r"me sale error|me aparece error|me pide (?:un |el )?codigo|"
    r"me (?:acaba de )?(?:salir|salio|sale|aparece|aparecio) (?:este|el|un) (?:letrero|aviso|mensaje)|"
    r"me saco|me expulso|contrasena incorrecta|clave incorrecta|olvide la contrasena|"
    r"se\s+(?:me\s+)?(?:(?:volvio|vuelve)\s+a\s+)?(?:salio|sale|salir|cayo|cae)|"
    r"(?:se|me)\s+(?:cerro|cierra)\s+(?:la\s+)?sesion|"
    r"me\s+(?:saca|desconecto|desconecta|expulsa|echo|echa)(?:\s+(?:de|del))?|"
    r"me\s+(?:volvio|vuelve)\s+a\s+(?:sacar|expulsar))\b"
)
ACCOUNT_SUPPORT_REQUEST = re.compile(
    r"\b(?:id de cuenta|identificador de cuenta|necesito ayuda con mi cuenta)\b"
)
DECLINES_PURCHASE = re.compile(
    r"\b(?:no\s+(?:quiero|busco|me interesa|me sirve|necesito|voy a comprar)|(?:quiero|necesito) cancelar)\b"
)
POSITIVE_CONFIRMATION = re.compile(
    r"^(?:si|si dale|si claro|si senor|si senora|claro que si|por favor|claro|dale|listo|perfecto|ok|okay|de acuerdo|acepto|hagale|"
    r"de una|me interesa|si me interesa|lo quiero|quiero comprar)"
    r"(?: por favor)?[.!?]*$"
)
PURCHASE_INTENT = re.compile(
    r"\b(?:si|cuando)\s+(?:te\s+)?(?:envio|mando|pago|consigno)\b"
)
INTEREST = re.compile(
    r"\b(?:me interesa|estoy interesad[oa]|si me interesa|quiero comprar|"
    r"lo quiero|la quiero|me sirve|de una|hagale|me la regalas(?: por favor)?|"
    r"me la activas|me la puedes activar|me lo activas|me lo puedes activar|"
    r"activamela|activamelo|activala|activalo|activa la cuenta)\b"
)
PAID = re.compile(
    r"\b(?:ya (?:te )?pague|te pague|pague|pago realizado|ya consigne|te consigne|transferi|ya (?:te )?(?:gire|deposite)|"
    r"ya (?:realice|hice|hize) (?:el pago|la transferencia)|ya (?:te )?cancele|ya te envie (?:el pago|la plata|el dinero|el comprobante))\b"
)
PAYMENT_PROOF = re.compile(r"\b(?:pago aprobado|transferencia exitosa|(?:comparto|adjunto|aqui esta|aqui va) (?:el |mi )?(?:comprobante|soporte)|(?:te acabo de enviar|ya te envie|te envie|te mande) (?:el |mi )?(?:soporte|comprobante))\b|^(?:hola )?(?:comprobante|soporte de pago)\b")
CATALOG_REQUEST = re.compile(r"\b(?:cuales (?:tienes|manejas|vendes)|(?:que|cuales) (?:plataformas|apps|servicios|cuentas) (?:tienes|manejas|vendes|hay)|catalogo|lista(?:do)? (?:de )?precios)\b")
PRODUCT_DETAILS = re.compile(r"\b(?:dispositivos?|equipos?|televisor|tv|celular|computador|simultane[oa]s?|premium|estandar|anuncios|publicidad|4k|resolucion|garantia|peliculas?|series?|partidos?|futbol|canales|instalar|instalacion)\b")
WARRANTY_REQUEST = re.compile(r"\b(?:garantia|garantias|garantizado|cobertura)\b")
PRICE_REQUEST = re.compile(r"\b(?:cuanto cuesta|cuanto vale|que vale|que precio|precio|tarifa|valor|cuanto es)\b")
DISCOUNT_REQUEST = re.compile(r"\b(?:descuento|descuentito|rebaja|rebajas|mas barato|mas economico|mejora el precio|precio especial|negociar el precio|bajame)\b")
VISUAL_HELP_REQUEST = re.compile(r"\b(?:mira|revisa|ayudame|ayuda|que dice|que aparece|que error|lee|interpreta|puedes ayudar)")
IMAGE_FINANCIAL_CONTEXT = re.compile(r"\b(?:comprobante|transferencia|consignacion|pago|pague|nequi|daviplata|llave|bancaria|credencial|contrasena|clave|codigo|otp)\b")
NUMBER_WORDS = {"un": 1, "una": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4,
                "cinco": 5, "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10,
                "once": 11, "doce": 12}
NUMBER_TERM = r"(?:\d+|" + "|".join(NUMBER_WORDS) + r")"
DURATION_REQUEST = re.compile(rf"\b({NUMBER_TERM})\s*(dias?|semanas?|mes(?:es)?|anos?)\b|\b(semanal|quincenal|mensual|trimestral|semestral|anual)\b")
QUANTITY_REQUEST = re.compile(rf"\b({NUMBER_TERM})\s+(cuentas?|pantallas?|perfiles?)\b")
DAVIPLATA_PAYMENT_INTENT = re.compile(
    r"\b(?:te voy a pagar|voy a pagar|voy a pagarte|te pago|pago|pagar|pagare|voy a hacer el pago)"
    r"\s+(?:por|con|en)\s+daviplata\b"
)
PAYMENT_REQUEST = re.compile(
    r"\b(?:nequi|davi ?plata|medio de pago|medios de pago|forma de pago|formas de pago|"
    r"metodo de pago|metodos de pago|datos de pago|medio pago|como pago|donde pago|donde hago el pago|"
    r"(?:a )?donde (?:te )?(?:mando|envio|transfiero|trasnfiero)|"
    r"regalame el pago|regalame el nequi|mandame el nequi|pasame el nequi|"
    r"envia(?:me)? el nequi|envia(?:me)? los medios de pago|"
    r"dame los medios de pago|pasar el nequi|pasar nequi|comparteme el nequi|"
    r"me puedes pasar el nequi|me puedes regalar el nequi|numero de nequi|"
    r"numero para pagar|a donde te pago|(?:a )?donde (?:te )?(?:puedo |debo )?pagar|"
    r"como (?:te )?(?:puedo |debo )?pagar|"
    r"(?:me )?(?:envias|pasas|compartes|regalas|mandas) (?:los datos )?para (?:enviar|mandar|pagar|consignar|transferir)(?: (?:el )?(?:dinero|pago|plata))?)\b"
)
PAYMENT_DESTINATION_QUESTION = re.compile(
    r"(?:si )?a (?:que|cual|q) numero"
    r"(?: (?:te )?(?:pago|envio|consigno|transfiero|mando|cancelo)"
    r"(?: (?:el pago|el dinero|la plata))?)?"
    r"(?: por favor)?"
)
PAYMENT_NUMBER_CONFIRMATION = re.compile(
    r"(?:si |y )?(?:(?:te )?(?:el pago|consigno|pago|transfiero|envio|mando|cancelo) (?:a|al) "
    r"(?:este|ese|el mismo|mismo|este mismo) numero|"
    r"(?:a|al) (?:este|ese|el mismo|mismo|este mismo) numero (?:te )?(?:consigno|pago|transfiero|envio|mando|cancelo)|"
    r"(?:a|al) (?:que|q|cual) numero (?:te )?(?:consigno|pago|transfiero|envio|mando|cancelo)|"
    r"(?:te )?cancelo (?:a|al) (?:este|ese|el mismo|mismo|este mismo) numero)"
    r"(?: por favor| porfa)?"
)
PAYMENT_ACCOUNT_QUESTION = re.compile(
    r"(?:me )?(?:envias|pasas|compartes|regalas|mandas) (?:la )?(?:cuenta|cuanta)(?: por favor| porfa)?"
)
ACKNOWLEDGEMENT = re.compile(r"(?:gracias|muchas gracias|muy amable|vale gracias|ok gracias|entendido)")
PAYMENT_TRANSFER_REQUEST = re.compile(
    r"\b(?:(?:tienes|tienen|manejas|manejan|cual es|me (?:regalas?|pasas?|envias?|compartes?|mandas?)|regalame|pasame|enviame) "
    r"(?:(?:porfa|por fa|por favor) )?(?:(?:la|una|tu|su) )?llave(?: para (?:pagar|depositar|consignar|transferir))?|"
    r"(?:a |en )?(?:donde|a que cuenta|a cual cuenta) (?:te )?(?:(?:puedo|debo) )?(?:giro|girar|deposito|depositar|consigno|consignar)|"
    r"pa (?:el )?pago)\b"
)
NEGATED_PAYMENT_REQUEST = re.compile(r"\bno\b.{0,45}\b(?:llave|girar|giro|depositar|pago|pagar|cancelo|cancelar|consigno|envies|mandes|compartas)\b")
WAITING = re.compile(r"(?:(?:ok|okay|okey|listo|vale|si) )?(?:dame un (?:momento|minuto|ratico)|un momento|espera|esperame|ya vuelvo)(?: por favor| porfa)?")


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


def catalog_entries(value):
    """Conserva identidad de productos inactivos para no cotizar combos parciales."""
    if not isinstance(value, list):
        return []
    entries = {}
    for row in value[:200]:
        if not isinstance(row, dict):
            continue
        key, name = row.get("key"), row.get("name")
        aliases = row.get("aliases")
        if (not isinstance(key, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,39}", key)
                or not isinstance(name, str) or not name.strip() or len(name) > 100
                or not isinstance(aliases, list) or key in entries):
            continue
        entries[key] = {**row, "key": key, "name": name.strip(),
                        "aliases": [alias for alias in aliases[:22] if isinstance(alias, str) and alias.strip()]}
    return list(entries.values())


def validated_prices(value):
    """Solo importes COP y duraciones enteros aprobados, sin convertir texto libre."""
    prices = {}
    for row in catalog_entries(value):
        amount, days = row.get("priceCop"), row.get("durationDays")
        if (row.get("enabled", True) is not True or row.get("stockAvailable") is not True
                or type(amount) is not int or not 1 <= amount <= 100_000_000
                or type(days) is not int or not 1 <= days <= 3660):
            continue
        prices[row["key"]] = row
    return prices


def _prices(profile):
    return validated_prices(getattr(profile, "platform_prices", []))


def _catalog(profile=None):
    catalog = dict(PLATFORM_CATALOG)
    for row in catalog_entries(getattr(profile, "platform_prices", [])):
        key = row["key"]
        aliases = {_normalized(alias) for alias in [row["name"], key, *row["aliases"]]}
        # Un atajo nuevo para una plataforma conocida sustituye su identidad
        # fija; «Prime Video» no son dos productos por usar /amazon_video.
        inherited_shortcuts = set()
        for old_key, previous in list(catalog.items()):
            if old_key != key and aliases.intersection(previous[0]):
                aliases.update(previous[0])
                aliases.update(PLATFORM_TYPOS.get(old_key, ()))
                inherited_shortcuts.update(previous[1])
                del catalog[old_key]
        previous = catalog.get(key, ((), ()))
        catalog[key] = (tuple(set(previous[0]) | aliases), tuple(set(previous[1]) | aliases | inherited_shortcuts))
    return catalog


def _platform_name(profile, key):
    return _prices(profile).get(key, {}).get("name", PLATFORM_NAMES.get(key, key))


def _combo_reply(profile, keys):
    prices = _prices(profile)
    if len(keys) < 2 or len(keys) > 10 or any(key not in prices or not _find_reply(profile, key) for key in keys):
        return None
    rows = [prices[key] for key in keys]
    amount = format(sum(row["priceCop"] for row in rows), ",").replace(",", ".")
    same_days = len({row["durationDays"] for row in rows}) == 1
    names = " + ".join(row["name"] if same_days else f'{row["name"]} ({row["durationDays"]} días)' for row in rows)
    duration = f' por {rows[0]["durationDays"]} días' if same_days else ""
    return f"{names}: ${amount} COP{duration}."


def _number(value):
    return (int(value) if len(value) <= 4 else 10001) if value.isdigit() else NUMBER_WORDS.get(value)


def _requested_days(text):
    days = []
    for match in DURATION_REQUEST.finditer(_normalized(text)):
        amount, unit, named = match.groups()
        if named:
            days.append({"semanal": 7, "quincenal": 15, "mensual": 30, "trimestral": 90, "semestral": 180, "anual": 365}[named])
        else:
            days.append(_number(amount) * (30 if unit.startswith("mes") else 365 if unit.startswith("ano") else 7 if unit.startswith("semana") else 1))
    if re.search(r"\bmedio mes\b", _normalized(text)):
        days.append(15)
    return set(days)


def _remaining_request(text, profile):
    remaining = _normalized(text)
    aliases = {term for key, (names, _) in _catalog(profile).items() for term in (*names, *PLATFORM_TYPOS.get(key, ()))}
    for alias in sorted(aliases, key=len, reverse=True):
        remaining = re.sub(rf"\b{re.escape(alias)}\b", " ", remaining)
    return remaining


def _unknown_combo_part(text, profile):
    # No perder una aplicación desconocida después de dos productos conocidos.
    text = re.sub(r"\b(disney|paramount)\s*\+", r"\1", text, flags=re.I)
    parts = re.split(r"\s*(?:\b(?:y|mas|con)\b)\s*", _normalized(text.replace(",", " y ").replace(";", " y ").replace("+", " y ")))
    filler = {"hola", "buenas", "buenos", "dias", "tardes", "noches", "quiero", "quisiera", "necesito", "un", "una", "de", "la", "el", "cuenta", "cuentas", "pantalla", "pantallas", "combo", "combos", "por", "favor", "porfa", "precio", "precios", "cuanto", "cuesta", "cuestan", "vale", "valen", "total", "seria", "me", "regalas", "gustaria", "tienes", "manejas"}
    filler.update({"estan", "esta", "disponible", "disponibles", "es", "posible", "se", "puede", "porfavor", "si", "ok", "gracias", "buen", "dia", "veci", "tambien"})
    return len(parts) > 1 and any(part.strip() and not _platforms_in_text(part, profile)
        and any(word not in filler for word in DURATION_REQUEST.sub(" ", QUANTITY_REQUEST.sub(" ", part)).split()) for part in parts)


def _catalogue_reply(profile, excluded_keys=()):
    excluded = set(excluded_keys)
    rows = [row for key, row in _prices(profile).items()
            if key not in excluded and _find_reply(profile, key)]
    rows.sort(key=lambda row: row["name"].casefold())
    if not rows:
        return None
    lines = [f'• {row["name"]}: ${format(row["priceCop"], ",").replace(",", ".")} COP por {row["durationDays"]} días.' for row in rows[:20]]
    more = "\nHay más opciones configuradas; dime cuál buscas." if len(rows) > 20 else ""
    return "Estas son las tarifas con stock confirmado:\n" + "\n".join(lines) + more + "\n¿Qué plataforma te interesa?"


def _quantity_reply(profile, key, amount):
    price = _prices(profile).get(key)
    if not price or not _find_reply(profile, key) or not 2 <= amount <= 10:
        return None
    unit = format(price["priceCop"], ",").replace(",", ".")
    total = format(price["priceCop"] * amount, ",").replace(",", ".")
    return f'{price["name"]}: {amount} cuentas independientes × ${unit} COP = ${total} COP por {price["durationDays"]} días. La disponibilidad puede cambiar al confirmar.'


def _quantity_clarification(profile, key, amount):
    return f'Para {_platform_name(profile, key)}, ¿quieres {amount} cuentas independientes o usar una cuenta en {amount} dispositivos?'


def _last_quantity(profile, history, clarification=False):
    last = _last_assistant(history)
    if clarification:
        for key in _prices(profile):
            for amount in range(2, 11):
                if _same_message(last, _quantity_clarification(profile, key, amount)):
                    return key, amount
        return None
    for item in reversed(history or []):
        if _history_value(item, "role") != "assistant":
            continue
        content = str(_history_value(item, "content") or "")
        if _normalized(content).startswith("estas son las tarifas") or "cuentas independientes o usar una cuenta" in _normalized(content):
            return None
        for key in _prices(profile):
            for amount in range(2, 11):
                if _same_message(content, _quantity_reply(profile, key, amount)):
                    return key, amount
        if _quoted_platforms(profile, content) or any(_same_message(content, _find_reply(profile, kind)) for kind in ("pago", "nequi")):
            return None
    return None


def _find_reply(profile, kind: str, text: str = ""):
    entries = _quick_replies(profile)
    catalog = _catalog(profile)
    if kind in catalog:
        if kind not in _prices(profile):
            return None
        _, aliases = catalog[kind]
        primary = [body for shortcut, body in entries if shortcut == kind]
        if primary:
            return primary[0].strip() if len(primary) == 1 else None
        exact_names = set(aliases)
        for alias in aliases:
            exact_names.update({f"respuesta {alias}", f"precio {alias}", f"info {alias}"})
        exact = [body for shortcut, body in entries if shortcut in exact_names]
        candidates = exact or [
            body
            for shortcut, body in entries
            if any(alias in shortcut for alias in aliases)
            and not any(word in shortcut for word in ("proceso", "pago", "nequi"))
        ]
    elif kind == "combos":
        candidates = [body for shortcut, body in entries if shortcut in {"combo", "combos"}]
    elif kind == "proceso":
        names = {"proceso", "proceso de compra"}
        candidates = [body for shortcut, body in entries if shortcut in names]
        if not candidates:
            candidates = [body for shortcut, body in entries if "proceso" in shortcut]
    elif kind in {"confianza", "disponibilidad"}:
        candidates = [body for shortcut, body in entries if shortcut == kind]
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


def _platform_spans(text: str, profile=None):
    normalized = _normalized(text)
    spans = []
    for key, (aliases, _) in _catalog(profile).items():
        terms = (*aliases, *PLATFORM_TYPOS.get(key, ()))
        for alias in terms:
            for match in re.finditer(rf"\b{re.escape(alias)}\b", normalized):
                spans.append((match.start(), match.end(), key))
    # «Netflix Internacional» no significa comprar también Netflix básico.
    matches = [span for span in spans if not any(other[0] <= span[0] and other[1] >= span[1]
               and other[1] - other[0] > span[1] - span[0] for other in spans)]
    return sorted(matches)


def _platforms_in_text(text: str, profile=None):
    return list(dict.fromkeys(span[2] for span in _platform_spans(text, profile)))


def has_unrequested_platform_reference(text: str, customer_text: str, history=None, profile=None) -> bool:
    """Bloquea ejemplos de plataformas que el cliente no pidió ni se le cotizaron."""
    mentioned = set(_platforms_in_text(text, profile))
    allowed = set(_platforms_in_text(customer_text, profile))
    allowed.update(_last_quoted_platforms(profile, history))
    return bool(mentioned - allowed)


def has_unapproved_model_question(text: str) -> bool:
    """Las preguntas del árbol son deterministas; el modelo no improvisa nuevas."""
    return "?" in text or "¿" in text


def _alternative_platform_choice(text: str, profile=None):
    normalized = _normalized(text)
    mentions = _platform_spans(normalized, profile)
    for left, right in zip(mentions, mentions[1:]):
        if left[2] != right[2] and re.search(r"\b(?:o|u)\b", normalized[left[1]:right[0]]):
            return True
    return False


def handoff_detail(profile, text: str, images=None, stock_blocks=None) -> str:
    """Motivo interno cerrado; nunca incluye texto del chat ni datos personales."""
    normalized = _normalized(text)
    if stock_blocks:
        return "stock"
    if WARRANTY_REQUEST.search(normalized):
        return "unconfirmed_offer"
    if PAID.search(normalized) or PAYMENT_PROOF.search(normalized) or PAYMENT_REQUEST.search(normalized):
        return "payment"
    if (SUPPORT_ISSUE.search(normalized) or ACCOUNT_SUPPORT_REQUEST.search(normalized)
            or ACCOUNT_PROBLEM.search(normalized)):
        return "account_support"
    if RENEWAL.search(normalized) and not NEW_PURCHASE.search(normalized):
        return "renewal"
    if MANUAL_COMMERCE.search(normalized):
        return "unsupported_plan"
    if DISNEY_STANDARD_REQUEST.search(normalized):
        return "unsupported_plan"
    if images:
        return "image_review"
    if _alternative_platform_choice(normalized, profile) or ALTERNATIVES.search(normalized):
        return "ambiguous"
    if _platforms_in_text(normalized, profile) or DISCOUNT_REQUEST.search(normalized):
        return "unconfirmed_offer"
    return "unclassified"


def _unresolved_plus_combo(text: str, platform: str) -> bool:
    """El sufijo de Disney+/Paramount+ no es un separador de productos."""
    for plus in re.finditer(r"\+", text):
        brand = {"disney": "disney", "paramount": "paramount"}.get(platform)
        if not brand or not re.search(rf"\b{brand}\s*$", text[:plus.start()], re.I):
            return True
        following = _normalized(text[plus.end():]).split()
        if following and following[0] not in {
            "por", "favor", "porfa", "porfavor", "cuanto", "cuesta", "cuestan",
            "seria", "vale", "valor", "precio", "es", "tiene", "tienes", "me",
            "vendes", "venden", "quiero", "quisiera", "comprar", "cuenta",
            "pantalla", "plataforma", "para", "de", "del", "mensual", "dia", "y",
            "dias", "como", "sale", "que", "garantia", "30", "un", "una",
        }:
            return True
    return False


def _last_commercial_step(profile, history):
    if not history:
        return None
    platform_replies = {
        key: _find_reply(profile, key) for key in _catalog(profile)
    }
    process_reply = _find_reply(profile, "proceso")
    payment_replies = [
        reply for reply in (_find_reply(profile, "nequi"), _find_reply(profile, "pago"))
        if reply
    ]
    for item in reversed(history):
        if _history_value(item, "role") != "assistant":
            continue
        content = str(_history_value(item, "content") or "")
        if _normalized(content).startswith("estas son las tarifas"):
            return "catalog"
        if "cuentas independientes o usar una cuenta" in _normalized(content):
            return "clarification"
        if any(_same_message(content, reply) for reply in payment_replies):
            # El envío de pago termina el flujo; no reutilizar una oferta anterior.
            return "payment"
        if _same_message(content, process_reply):
            return "process"
        if _quoted_platforms(profile, content, platform_replies):
            return "platform"
    return None


def _last_quoted_platforms(profile, history):
    """Detecta una cotización ya enviada como último paso comercial del chat."""
    if not history:
        return set()
    payment_replies = {
        reply for reply in (_find_reply(profile, "nequi"), _find_reply(profile, "pago"))
        if reply
    }
    platform_replies = {
        key: _find_reply(profile, key) for key in _catalog(profile)
    }
    for item in reversed(history):
        if _history_value(item, "role") != "assistant":
            continue
        content = str(_history_value(item, "content") or "")
        if _normalized(content).startswith("estas son las tarifas") or "cuentas independientes o usar una cuenta" in _normalized(content):
            return set()
        if any(
            _same_message(content, reply) for reply in payment_replies
        ):
            return set()
        matching_platforms = _quoted_platforms(profile, content, platform_replies)
        if matching_platforms:
            return matching_platforms
    return set()


def _last_offer_is_for_platform(profile, history, platform: str) -> bool:
    return _last_quoted_platforms(profile, history) == {platform}


def _quoted_platforms(profile, content: str, platform_replies=None):
    replies = platform_replies or {key: _find_reply(profile, key) for key in _catalog(profile)}
    normalized = _normalized(content)
    combo_keys = _platforms_in_text(content, profile)
    if "cuentas independientes" in normalized:
        for key in combo_keys:
            if any(_same_message(content, _quantity_reply(profile, key, amount)) for amount in range(2, 11)):
                return {key}
    if len(combo_keys) > 1 and _same_message(content, _combo_reply(profile, combo_keys)):
        return set(combo_keys)
    return {
        key for key, reply in replies.items() if reply and (
            _same_message(content, reply)
            or re.search(rf"(?:^| ){re.escape(_normalized(_platform_name(profile, key) + ' ' + reply))}(?: |$)", normalized)
        )
    }


def _shows_interest(text: str) -> bool:
    normalized = _normalized(text).strip()
    normalized = re.sub(r"\bsi{2,}\b", "si", normalized)
    normalized = re.sub(r"\bporfa(?:vor)?\b", "por favor", normalized)
    normalized = re.sub(r"\bpor ?fis\b", "por favor", normalized)
    normalized = re.sub(r"\bokey\b", "okay", normalized)
    return bool(
        INTEREST.search(normalized)
        or re.search(r"\b(?:(?:me )?(?:vendes|regalas|reagalas|das)|deme|dame|regalame|vendeme) (?:una|un|1)(?: cuenta| pantalla)?(?: por favor| gracias)?$", normalized)
        or POSITIVE_CONFIRMATION.fullmatch(normalized)
        or PURCHASE_INTENT.search(normalized)
        or re.fullmatch(r"(?:si|claro|dale|listo|perfecto|ok|okay|por favor)(?: (?:si|claro|dale|listo|perfecto|ok|okay|por favor)){1,3}", normalized)
    )


def _payment_question(text: str) -> bool:
    text = _normalized(text.replace("#", " numero "))
    text = re.sub(r"\bx fa\b", "por favor", text)
    text = re.sub(r"^(?:(?:vale|si|listo|por favor|porfa|por fa) )+", "", text)
    text = re.sub(r" (?:por favor|porfa|por fa|disculpa)$", "", text)
    return bool(PAYMENT_DESTINATION_QUESTION.fullmatch(text) or re.fullmatch(
        r"(?:(?:me regalas|regalame|pasame|me pasas) )?(?:(?:a|al) (?:este|ese|mismo|el mismo) numero|"
        r"(?:el )?numero|a (?:que|q) (?:numero|numer))(?: (?:para (?:hacerte )?(?:la transferencia|el pago)|"
        r"(?:te )?(?:envio|consigno|pago)))?", text))


def _requests_payment(text, commercial_step):
    normalized = _normalized(text)
    return bool(PAYMENT_REQUEST.search(normalized) or DAVIPLATA_PAYMENT_INTENT.search(normalized)
        or _payment_question(text) or PAYMENT_NUMBER_CONFIRMATION.fullmatch(normalized)
        or (commercial_step == "process" and PAYMENT_ACCOUNT_QUESTION.fullmatch(normalized))
        or PAYMENT_TRANSFER_REQUEST.search(normalized))


def _same_message(left: str, right: str | None) -> bool:
    def body(value):
        return re.sub(r"^(?:(?:hola|buenos dias|buenas tardes|buenas noches)\s+)+", "", _normalized(value))
    return bool(right and body(left) == body(right))


def _learned_reply(profile, text: str):
    """Aplica solo una regla exacta aprobada; jamás genera texto nuevo."""
    normalized_text = _normalized(text)
    entries = _quick_replies(profile)
    rules = getattr(profile, "learning_rules", []) or []
    reserved = re.compile(
        r"\b(?:netflix|disney|prime|amazon|spotify|hbo|max|paramount|"
        r"nequi|daviplata|pago|pagos|soporte|ayuda|cuenta|contrasena|"
        r"clave|codigo|acceso|llave|girar|reactivar|renovar|entrar|ingresar|error|revendedor)\b"
    )
    for rule in rules:
        if not isinstance(rule, dict):
            continue
        triggers = rule.get("triggerPhrases")
        action = rule.get("action")
        shortcut = rule.get("quickReplyShortcut")
        if action not in {"handoff", "quick_reply"} or not isinstance(triggers, list):
            continue
        for trigger in triggers[:5]:
            if not isinstance(trigger, str):
                continue
            phrase = _normalized(trigger)
            if (len(phrase.split()) < 2 or reserved.search(phrase)
                    or re.search(r"\b(?:dato de acceso oculto|datos ocultos|telefono|correo|numero)\b", phrase)
                    or phrase in {"cuanto vale", "cuanto cuesta", "que precio", "listado precios"}):
                continue
            if f" {phrase} " not in f" {normalized_text} ":
                continue
            if action == "handoff":
                return (None, True)
            if not isinstance(shortcut, str):
                continue
            key = _normalized(shortcut.lstrip("/"))
            if key in {"enlace", "hogar", "celular", "cerrarsesion"} or (key in {"combo", "combos"} and not re.search(r"\bcombos?\b", phrase)):
                continue
            bodies = [body for candidate, body in entries if candidate == key]
            if len(bodies) == 1:
                return (bodies[0].strip(), False)
    return None


def _procedural_only_reply(profile, text: str, images: list, greeted: bool, history=None, stock_blocks=None):
    """Devuelve (texto, handoff) para las ramas comerciales aprobadas del árbol."""
    kb = profile.kb_text or ""
    if profile.role != "asistente_comercial":
        return None
    if START not in kb:
        return (None, True)  # Sin árbol comercial no se permite la respuesta abierta del modelo.
    if kb.count(START) != 1 or kb.count(END) != 1 or kb.index(START) > kb.index(END):
        return (None, True)  # Guía incompleta: nunca habilitar una respuesta abierta.

    normalized_text = _normalized(text)
    if PAID.search(normalized_text) or PAYMENT_PROOF.search(normalized_text):
        return (None, True)  # Validación del dueño antes de saludo, confianza u oferta.
    if NEGATED_PAYMENT_REQUEST.search(normalized_text) or re.search(
        r"\b(?:dato|datos) de acceso ocult[oa]s?\b|\bdatos ocultos\b", normalized_text
    ):
        return (None, True)  # No inferir intención ni aprender del texto redactado.

    if images and not normalized_text:
        return (None, True)  # Imagen sin contexto: no asumir si es soporte o comprobante.

    cleaned = MARKETPLACE.sub(" ", text)
    greeting_only = bool(GREETINGS.fullmatch(_normalized(cleaned)) or GENERAL_INQUIRY.fullmatch(_normalized(cleaned)))
    if images and greeting_only:
        return (None, True)  # No responder a una imagen sin una petición que explique qué revisar.
    if greeting_only:
        if greeted or _last_assistant(history):
            return (None, False)
        greeting = (profile.greeting or "").strip()
        if not greeting:
            return (None, True)
        # El árbol canónico exige que el saludo inicial abra el flujo con la
        # pregunta aprobada de plataforma. El saludo editable puede traerla ya.
        if "en que plataforma tienes interes" not in _normalized(greeting):
            greeting = f"{greeting}\n¿En qué plataforma tienes interés?"
        return (greeting, False)

    last = _last_assistant(history)
    # Una consulta de acceso/funcionamiento nunca se trata como intención de compra.
    if (SUPPORT_ISSUE.search(normalized_text)
            or ACCOUNT_SUPPORT_REQUEST.search(normalized_text)
            or (ACCOUNT_PROBLEM.search(normalized_text) and re.search(r"\b(?:cuenta|pantalla|perfil|sesion|netflix|disney|prime|amazon|hbo|max)\b", normalized_text))
            or MANUAL_COMMERCE.search(normalized_text)
            or (RENEWAL.search(normalized_text) and not NEW_PURCHASE.search(normalized_text))
            or (POST_SALE.search(normalized_text) and not NEW_PURCHASE.search(normalized_text))
            or DECLINES_PURCHASE.search(normalized_text)):
        return (None, True)

    if DISNEY_STANDARD_REQUEST.search(normalized_text):
        return (None, True)  # Disney Estándar/sin ESPN no se ofrece; escalar sin avisar al cliente.
    if DISCOUNT_REQUEST.search(normalized_text):
        return (None, True)  # No hay una política aprobada de descuentos o negociación.
    if images and IMAGE_FINANCIAL_CONTEXT.search(normalized_text):
        return (None, True)  # Un comprobante o dato de acceso siempre queda para revisión humana.
    if images and VISUAL_HELP_REQUEST.search(normalized_text):
        return None  # El modelo puede leer la imagen según los límites del guion comercial.
    if _alternative_platform_choice(normalized_text, profile):
        options = [_platform_name(profile, key) for key in _platforms_in_text(normalized_text, profile)]
        return (f"¿Cuál de estas plataformas quieres consultar: {' o '.join(options)}?", False)
    if ALTERNATIVES.search(normalized_text):
        excluded = set(_platforms_in_text(normalized_text, profile))
        if not excluded and re.search(r"\bademas de esas\b|\bademas de esos\b", normalized_text):
            excluded = set(_last_quoted_platforms(profile, history))
            if not excluded:
                return ("¿Qué plataformas tienes en mente? Así te digo cuáles otras hay.", False)
        reply = _catalogue_reply(profile, excluded)
        return (reply, reply is None)
    # Una petición genérica que quedó sin saliente no debe eclipsar la nueva
    # selección concreta dentro de la misma ráfaga. Soporte/pago ya se revisaron
    # sobre el texto íntegro; se mantienen los demás fragmentos del cliente.
    lines = text.splitlines()
    if len(lines) > 1 and any(_platforms_in_text(line, profile) for line in lines):
        text = "\n".join(line for line in lines if not (
            CATALOG_REQUEST.search(_normalized(line)) and not _platforms_in_text(line, profile)))
        normalized_text = _normalized(text)
    commercial_step = _last_commercial_step(profile, history)
    if PAYMENT_ACCOUNT_QUESTION.fullmatch(normalized_text) and commercial_step != "process":
        return (None, True)  # «La cuenta» puede ser una credencial, no un medio de pago.
    if (re.search(r"\b(?:numero|numer|cuentas?|pantallas?)\b", normalized_text)
            and re.search(r"\b(?:tengo|mi|llamo|escribo|soporte|ayuda)\b", normalized_text)
            and not _requests_payment(text, commercial_step)
            and not NEW_PURCHASE.search(normalized_text)):
        return (None, True)  # Consultas personales/de soporte sobre números o cuentas.
    platforms = _platforms_in_text(normalized_text, profile)
    # No hay un dato estructurado de garantía que autorice al modelo a asegurarla.
    # Una duda o reclamo en contexto de venta pasa al dueño sin contestación.
    if WARRANTY_REQUEST.search(normalized_text):
        return (None, True)
    if re.search(r"(?:[-−]\s*\d+|\b\d+[.,/]\d+)\s+(?:cuentas?|pantallas?|perfiles?|dias?|mes(?:es)?|anos?)\b", text, re.I):
        return (None, True)
    units = r"(?:cuentas?|pantallas?|perfiles?|dias?|mes(?:es)?|anos?)"
    if re.search(rf"\b(?:mas de|menos de|al menos|hasta|maximo|minimo)\s+{NUMBER_TERM}\s+{units}\b|\b(?:entre\s+{NUMBER_TERM}\s+(?:y|a)|{NUMBER_TERM}\s+(?:o|a))\s+{NUMBER_TERM}\s+{units}\b", normalized_text):
        return (None, True)
    if re.search(r"\b(?:varias|muchas|algunas|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|treinta)\s+(?:cuentas|pantallas|perfiles)\b", normalized_text):
        return (None, True)
    clarification = _last_quantity(profile, history, clarification=True)
    relevant = platforms or ([clarification[0]] if clarification else list(_last_quoted_platforms(profile, history)))
    if (clarification and not platforms
            and not re.fullmatch(r"(?:si )?(?:quiero )?(?:las )?(?:cuentas )?independientes(?: por favor| porfa)?", normalized_text)):
        return (None, True)  # No inferir modalidad tras preguntar por cuentas o dispositivos.
    if (PRICE_REQUEST.search(normalized_text) and not relevant
            and not CATALOG_REQUEST.search(normalized_text)):
        return ("¿De qué plataforma quieres consultar el precio?", False)
    requested_days = _requested_days(text)
    prices = _prices(profile)

    def record_stock_blocks(keys):
        if stock_blocks is None:
            return
        rows = catalog_entries(getattr(profile, "platform_prices", []))
        potential = validated_prices([{**row, "stockAvailable": True} for row in rows])
        stock_blocks.extend(
            key for key in keys if key in potential and key not in prices
            and (not requested_days or potential[key]["durationDays"] in requested_days)
        )

    if requested_days and (len(requested_days) != 1 or not relevant or any(
            key not in prices or prices[key]["durationDays"] not in requested_days for key in relevant)):
        if len(requested_days) == 1:
            record_stock_blocks(relevant)
        return (None, True)
    remaining_request = _remaining_request(text, profile)
    if DISNEY_PREMIUM_REQUEST.search(normalized_text):
        remaining_request = re.sub(r"\bpremium\b", " ", remaining_request)
    if PRODUCT_DETAILS.search(remaining_request):
        if PRICE_REQUEST.search(normalized_text) and platforms:
            reply = _combo_reply(profile, platforms) if len(platforms) > 1 else (
                _find_reply(profile, platforms[0]) if platforms[0] in prices else None
            )
            if reply is None:
                record_stock_blocks(platforms)
            return (reply, reply is None)
        if not platforms and not relevant:
            return (None, True)  # No proponer plataformas ante una petición ambigua como «de fútbol».
        return None  # El modelo puede responder solo con datos explícitos de la guía aprobada.
    if re.search(r"\b(?:no (?:son |sean |las quiero )?independientes|compartid[oa]s?|misma cuenta)\b", normalized_text):
        return (None, True)
    if len(platforms) > 1 and _unknown_combo_part(text, profile):
        return (None, True)

    quantity = list(QUANTITY_REQUEST.finditer(normalized_text))
    previous_quantity = _last_quantity(profile, history)
    if previous_quantity and not quantity and re.search(r"\b(?:(?:solo )?(?:una|uno|un|1) de|(?:deme|dame|regalame) (?:una|uno|un|1))\b", normalized_text):
        if len(relevant) != 1 or _unknown_combo_part(text, profile):
            return (None, True)
        reply = _find_reply(profile, relevant[0])
        if reply is None:
            record_stock_blocks(relevant)
        return (reply, reply is None)
    if clarification and re.fullmatch(r"(?:si )?(?:quiero )?(?:las )?(?:cuentas )?independientes(?: por favor| porfa)?", normalized_text):
        key, amount = clarification
        reply = _quantity_reply(profile, key, amount)
        if reply is None:
            record_stock_blocks([key])
        return (reply, reply is None)
    if quantity:
        amounts = {_number(match.group(1)) for match in quantity}
        if len(amounts) == 1 and amounts == {1} and len(relevant) > 1:
            # Una unidad del combo sigue siendo una cotización conjunta: suma
            # la tarifa de cada servicio en vez de escalar por ambigüedad.
            quantity = []
        else:
            if len(amounts) != 1 or len(relevant) != 1 or any(amount < 1 or amount > 10 for amount in amounts):
                return (None, True)
            amount = amounts.pop()
            key = relevant[0]
            if amount > 1:
                if _unknown_combo_part(text, profile):
                    return (None, True)
                if any(match.group(2).startswith(("pantalla", "perfil")) for match in quantity) and "independientes" not in normalized_text:
                    return (_quantity_clarification(profile, key, amount), False)
                if previous_quantity == (key, amount):
                    if _requests_payment(text, commercial_step) and not NEGATED_PAYMENT_REQUEST.search(normalized_text) and commercial_step in {"platform", "process"}:
                        reply = (_find_reply(profile, "nequi") or _find_reply(profile, "pago")) if "nequi" in normalized_text else _find_reply(profile, "pago")
                        return (reply, True)
                    if _shows_interest(normalized_text) and commercial_step == "platform":
                        reply = _find_reply(profile, "proceso")
                        return (reply, reply is None)
                    return (None, False)
                reply = _quantity_reply(profile, key, amount)
                if reply is None:
                    record_stock_blocks([key])
                return (reply, reply is None)
            if previous_quantity and previous_quantity[0] == key:
                if _unknown_combo_part(text, profile):
                    return (None, True)
                reply = _find_reply(profile, key)
                if reply is None:
                    record_stock_blocks([key])
                return (reply, reply is None)
    if CATALOG_REQUEST.search(normalized_text) and not re.search(r"\b(?:pago|pagar|nequi|daviplata|llave)\b", normalized_text):
        reply = _catalogue_reply(profile)
        return (None, False) if reply and _same_message(last, reply) else (reply, reply is None)
    if re.search(r"\b(?:es seguro|puedo confiar|si es confiable|es confiable)\b", normalized_text):
        reply = _find_reply(profile, "confianza") if commercial_step in {"platform", "process"} else None
        return (None, False) if reply and _same_message(last, reply) else (reply, reply is None)
    requests_payment = _requests_payment(text, commercial_step)
    if requests_payment and not PAID.search(normalized_text) and not NEGATED_PAYMENT_REQUEST.search(normalized_text):
        if commercial_step in {"platform", "process"}:
            payment_reply = (
                _find_reply(profile, "nequi") or _find_reply(profile, "pago")
                if "nequi" in _normalized(text)
                else _find_reply(profile, "pago")
            )
            return (payment_reply, True)
        return (None, True)

    new_platform = any(not _last_offer_is_for_platform(profile, history, key) for key in platforms)
    if commercial_step == "platform" and _shows_interest(normalized_text) and not new_platform:
        process_reply = _find_reply(profile, "proceso")
        return (process_reply, process_reply is None)
    if commercial_step == "process" and _shows_interest(normalized_text) and not new_platform:
        # Confirmación del proceso: esperar la solicitud de medio de pago.
        return (None, False)

    if ACKNOWLEDGEMENT.fullmatch(normalized_text):
        return (None, False)
    if WAITING.fullmatch(normalized_text):
        return (None, False)

    platform_was_requested = "plataforma" in _normalized(last) and any(
        word in _normalized(last) for word in ("interes", "buscas", "buscando")
    )
    if re.search(r"\bcombos?\b", normalized_text) and len(platforms) < 2:
        reply = _find_reply(profile, "combos")
        if reply and _same_message(last, reply):
            return (None, False)
        return (reply, reply is None)
    if platforms:
        if len(platforms) > 10:
            return (None, True)
        if len(platforms) > 1:
            reply = _combo_reply(profile, platforms)
            if reply is None:
                record_stock_blocks(platforms)
                return (None, True)
            if _last_quoted_platforms(profile, history) == set(platforms):
                return (None, False)
            return (reply, False)
        aliases = _catalog(profile)[platforms[0]][0]
        disney_with_espn = platforms[0] == "disney" and bool(DISNEY_WITH_ESPN_REQUEST.search(normalized_text))
        if not disney_with_espn and (
            _unresolved_plus_combo(text, platforms[0])
            or any(re.search(rf"\b{re.escape(alias)}\b\s+(?:y|mas|con)\s+\S+", normalized_text) for alias in aliases)
        ):
            return (None, True)  # Otra plataforma solicitada no pudo identificarse.
        requested = [key for key in platforms if not _last_offer_is_for_platform(profile, history, key)]
        if not requested:
            return (None, False)
        replies = [(key, _find_reply(profile, key)) for key in requested]
        if any(reply is None for _, reply in replies):
            record_stock_blocks(requested)
            return (None, True)
        if len(platforms) == 1:
            return (replies[0][1], False)

    learned = _learned_reply(profile, text)
    if learned is not None:
        return learned

    if commercial_step in {"platform", "process"}:
        return None  # Preguntas seguras siguen al modelo; pagos/soporte ya se filtraron arriba.

    if platform_was_requested and _user_messages_after_last_assistant(history) <= 1:
        # Plataforma nueva o respuesta ambigua: el dueño puede intervenir sin inventar oferta.
        return (None, False)

    return (None, True)  # Sin una rama aprobada, silencio y handoff interno; no respuesta abierta.


def procedural_only_reply(profile, text: str, images: list, greeted: bool, history=None, stock_blocks=None):
    """Afirma disponibilidad de Spotify solo junto a la oferta aprobada y stock vigente."""
    result = _procedural_only_reply(profile, text, images, greeted, history, stock_blocks)
    if result is None:
        return None
    reply, handoff = result
    if not reply or handoff:
        return result
    normalized_text = _normalized(text)
    platforms = _platforms_in_text(normalized_text, profile)
    if (
        platforms != ["spotify"]
        or not SPOTIFY_AVAILABILITY_QUESTION.search(normalized_text)
        or _requested_days(text)
        or QUANTITY_REQUEST.search(normalized_text)
    ):
        return result
    approved_reply = _find_reply(profile, "spotify")
    if not approved_reply or not _same_message(reply, approved_reply):
        return result
    greeting = re.match(
        r"^\s*((?:¡\s*)?(?:hola|buenos?\s+d[ií]as|buenas?\s+(?:tardes|noches))\b[!,¡.\s]*)",
        reply,
        flags=re.IGNORECASE,
    )
    greeting_text = greeting.group(1).strip() if greeting else ""
    body = reply[greeting.end():].lstrip() if greeting else reply
    if re.match(r"^\s*(?:si\b|claro\b|por supuesto\b)", _normalized(body)):
        return result
    affirmative = "Sí. "
    prefix = f"{greeting_text} " if greeting_text else ""
    return (f"{prefix}{affirmative}{body or approved_reply}", handoff)
