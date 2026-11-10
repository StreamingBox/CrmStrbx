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
        ("hbo max", "hbo", "max"),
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
    "spotify": ("spoty",),
    "paramount": ("paramoun",),
    "prime": ("primevideo",),
    "crunchyroll": ("cronyiroll",),
}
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
    r"lo quiero|la quiero|me sirve|de una|hagale)\b"
)
PAID = re.compile(
    r"\b(?:ya (?:te )?pague|te pague|pague|pago realizado|ya consigne|te consigne|transferi|ya (?:te )?(?:gire|deposite)|"
    r"ya (?:realice|hice|hize) (?:el pago|la transferencia)|ya (?:te )?cancele|ya te envie (?:el pago|la plata|el dinero|el comprobante))\b"
)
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
    r"(?:a|al) (?:este|ese|el mismo|mismo|este mismo) numero (?:te )?(?:consigno|pago|transfiero|envio|mando|cancelo))"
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
        if (row.get("enabled", True) is not True or type(amount) is not int or not 1 <= amount <= 100_000_000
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


def _find_reply(profile, kind: str, text: str = ""):
    entries = _quick_replies(profile)
    catalog = _catalog(profile)
    if kind in catalog:
        if any(row["key"] == kind for row in catalog_entries(getattr(profile, "platform_prices", []))) and kind not in _prices(profile):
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


def _platforms_in_text(text: str, profile=None):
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
    return list(dict.fromkeys(span[2] for span in sorted(matches)))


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


def _unavailable_reply(profile, keys):
    template = _find_reply(profile, "disponibilidad")
    return template.replace("{plataforma}", ", ".join(_platform_name(profile, key) for key in keys)) if template else None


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
    greeting_only = bool(GREETINGS.fullmatch(_normalized(cleaned)) or GENERAL_INQUIRY.fullmatch(_normalized(cleaned)))
    if greeting_only:
        if greeted or _last_assistant(history):
            return (None, False)
        greeting = (profile.greeting or "").strip()
        if not greeting:
            greeting = f"Hola, soy {profile.agent_name}, el asistente virtual."
        if "plataforma" not in _normalized(greeting):
            greeting += "\n¿En qué plataforma tienes interés?"
        return (greeting, False)

    last = _last_assistant(history)
    normalized_text = _normalized(text)
    # Una consulta de acceso/funcionamiento nunca se trata como intención de compra.
    if (SUPPORT_ISSUE.search(normalized_text)
            or ACCOUNT_SUPPORT_REQUEST.search(normalized_text)
            or (ACCOUNT_PROBLEM.search(normalized_text) and re.search(r"\b(?:cuenta|pantalla|perfil|sesion|netflix|disney|prime|amazon|hbo|max)\b", normalized_text))
            or MANUAL_COMMERCE.search(normalized_text)
            or (RENEWAL.search(normalized_text) and not NEW_PURCHASE.search(normalized_text))
            or (POST_SALE.search(normalized_text) and not NEW_PURCHASE.search(normalized_text))
            or DECLINES_PURCHASE.search(normalized_text)):
        return (None, True)

    commercial_step = _last_commercial_step(profile, history)
    if re.search(r"\b(?:es seguro|puedo confiar|si es confiable|es confiable)\b", normalized_text):
        reply = _find_reply(profile, "confianza") if commercial_step in {"platform", "process"} else None
        return (None, False) if reply and _same_message(last, reply) else (reply, reply is None)
    if ALTERNATIVES.search(normalized_text):
        return (None, True)  # No cotizar lo excluido ni inventar un catálogo.
    if PAID.search(normalized_text):
        # Un pago confirmado lo valida el dueño; no repetir ofertas ni datos.
        return (None, True)
    requests_payment = (
        PAYMENT_REQUEST.search(normalized_text)
        or DAVIPLATA_PAYMENT_INTENT.search(normalized_text)
        or _payment_question(text)
        or PAYMENT_NUMBER_CONFIRMATION.fullmatch(normalized_text)
        or (commercial_step == "process" and PAYMENT_ACCOUNT_QUESTION.fullmatch(normalized_text))
        or PAYMENT_TRANSFER_REQUEST.search(normalized_text)
    )
    if requests_payment and not PAID.search(normalized_text) and not NEGATED_PAYMENT_REQUEST.search(normalized_text):
        if commercial_step in {"platform", "process"}:
            payment_reply = (
                _find_reply(profile, "nequi") or _find_reply(profile, "pago")
                if "nequi" in _normalized(text)
                else _find_reply(profile, "pago")
            )
            return (payment_reply, True)
        return (None, True)

    platforms = _platforms_in_text(normalized_text, profile)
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
                return (_unavailable_reply(profile, [key for key in platforms if not _find_reply(profile, key)] or platforms), True)
            if _last_quoted_platforms(profile, history) == set(platforms):
                return (None, False)
            return (reply, False)
        aliases = _catalog(profile)[platforms[0]][0]
        if _unresolved_plus_combo(text, platforms[0]) or any(re.search(rf"\b{re.escape(alias)}\b\s+(?:y|mas|con)\s+\S+", normalized_text) for alias in aliases):
            return (None, True)  # Otra plataforma solicitada no pudo identificarse.
        requested = [key for key in platforms if not _last_offer_is_for_platform(profile, history, key)]
        if not requested:
            return (None, False)
        replies = [(key, _find_reply(profile, key)) for key in requested]
        if any(reply is None for _, reply in replies):
            return (_unavailable_reply(profile, [key for key, reply in replies if reply is None]), True)
        if len(platforms) == 1:
            return (replies[0][1], False)

    if commercial_step == "platform":
        return (None, True)
    if commercial_step == "process":
        return (None, True)

    learned = _learned_reply(profile, text)
    if learned is not None:
        return learned

    if platform_was_requested and _user_messages_after_last_assistant(history) <= 1:
        # Plataforma nueva o respuesta ambigua: el dueño puede intervenir sin inventar oferta.
        return (None, False)

    return (None, True)
