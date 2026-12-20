import unittest
from types import SimpleNamespace
from commercial_guard import (
    START,
    END,
    has_internal_handoff_announcement,
    has_internal_shortcut,
    has_unconfirmed_commercial_correction,
    procedural_only_reply,
)


class CommercialGuardTest(unittest.TestCase):
    def test_blocks_internal_handoff_promises_but_not_customer_information(self):
        for text in [
            "Te paso con el dueño para resolver tu acceso.",
            "Entendido, pasa al dueño para revisar tu cuenta.",
            "Te voy a pasar con alguien del equipo.",
            "El equipo se pondrá en contacto contigo.",
            "El dueño te va a ayudar con eso.",
            "Voy a revisar tu caso con el propietario.",
            "Te canalizo con el equipo para confirmar el pago.",
        ]:
            self.assertTrue(has_internal_handoff_announcement(text), text)
        for text in [
            "Te paso los datos de pago configurados.",
            "Te envío la información de la cuenta.",
            "El dueño de la cuenta confirmó la fecha.",
        ]:
            self.assertFalse(has_internal_handoff_announcement(text), text)

    def test_internal_shortcuts_and_links_are_not_sent_as_free_text(self):
        for text in ["/proceso", "Respuesta: /pago"]:
            self.assertTrue(has_internal_shortcut(text), text)
        self.assertFalse(has_internal_shortcut("Consulta https://crm.example/pago para ver el estado."))
        self.assertFalse(has_internal_shortcut("Listo, te envío los datos de pago."))

    def test_unconfirmed_commercial_corrections_are_internal(self):
        for text in [
            "Antes de seguir, quiero corregir mi mensaje anterior: no puedo confirmar ese precio ni la garantía de Netflix, así que no los tomes como válidos por ahora.",
            "No te puedo asegurar la disponibilidad; no lo tomes como confirmado.",
            "Por aquí no puedo darte el proceso de compra.",
        ]:
            self.assertTrue(has_unconfirmed_commercial_correction(text), text)
        self.assertFalse(has_unconfirmed_commercial_correction("Te comparto el proceso de compra aprobado."))

    def test_warranty_questions_and_objections_escalate_silently(self):
        history = [
            {"role": "assistant", "content": self.profile.quick_replies[0]["body"]},
            {"role": "assistant", "content": self.profile.quick_replies[1]["body"]},
        ]
        for text in ["Aaaaa no me das garantía", "Netflix tiene garantía?", "La garantía es completa?"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), (None, True), text)

    def test_unconfirmed_stock_is_internal_and_only_for_a_quote(self):
        self.profile.platform_prices[0]["stockAvailable"] = False
        blocked = []
        self.assertEqual(procedural_only_reply(self.profile, "Quiero Netflix", [], False, stock_blocks=blocked), (None, True))
        self.assertEqual(blocked, ["netflix"])
        blocked.clear()
        self.assertEqual(procedural_only_reply(self.profile, "No puedo entrar a Netflix", [], False, stock_blocks=blocked), (None, True))
        self.assertEqual(blocked, [])

    def test_november_9_acceptances_payment_and_support_priority(self):
        history = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        for text in ["Deme una", "Si me reagalas 1 porfa", "Si la quiero", "Listo me vendes una"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), ("Proceso de compra.", False), text)
        for text in ["A este número", "Donde te mando", "Vale a qué número envío", "Número!", "A q #", "X fa el #", "A donde hago el pago?"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), ("Medios de pago: ...", True), text)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, True), text)
        for text in ["No puedo entrar a Netflix, a este número?", "Ya hize el pago", "No quiero comprar, donde te mando"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), (None, True), text)

    def test_paramount_suffix_and_switch_from_combo_to_single(self):
        self.profile.quick_replies.extend([{"shortcut": "paramount", "body": "Paramount 12.000 por 30 días."}, {"shortcut": "prime", "body": "Prime 9.000 por 30 días."}])
        self.profile.platform_prices = [{"key": k, "name": name, "aliases": [k], "priceCop": price, "durationDays": 30, "enabled": True, "stockAvailable": True} for k,name,price in [("netflix","Netflix",15000),("prime","Prime Video",9000),("paramount","Paramount",12000)]]
        for text in ["En la Paramount+", "Paramoun", "Paramount + por favor"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), ("Paramount 12.000 por 30 días.", False), text)
        history = [{"role": "assistant", "content": "Netflix + Prime Video: $24.000 COP por 30 días."}]
        self.assertEqual(procedural_only_reply(self.profile, "Y solo Amazon\nPor el momento", [], True, history), ("Prime 9.000 por 30 días.", False))
        self.assertEqual(procedural_only_reply(self.profile, "Netflix y Prime", [], True, history), (None, False))
        self.assertEqual(procedural_only_reply(self.profile, "Paramount+ servicio desconocido", [], True, []), (None, True))

    def setUp(self):
        self.profile = SimpleNamespace(
            role="asistente_comercial",
            kb_text=START + "Procedimiento comercial" + END,
            greeting="Hola 👋",
            agent_name="Strbx",
            quick_replies=[
                {"shortcut": "netflix", "body": "Netflix mensual: $10.800."},
                {"shortcut": "proceso", "body": "Proceso de compra."},
                {"shortcut": "pago", "body": "Medios de pago: ..."},
                {"shortcut": "nequi", "body": "Nequi: ..."},
            ],
            platform_prices=[{"key": "netflix", "name": "Netflix", "aliases": ["netflix"], "priceCop": 10800, "durationDays": 30, "enabled": True, "stockAvailable": True}],
        )

    def test_marketplace_greeting_once(self):
        text = "Hola, ¿sigue disponible? https://www.facebook.com/marketplace/item/123/"
        answer, handoff = procedural_only_reply(self.profile, text, [], False)
        self.assertIn("¿En qué plataforma", answer)
        self.assertFalse(handoff)
        already_configured = [{"role": "assistant", "content": "Hola, ¿en qué plataforma tienes interés?"}]
        self.assertEqual(
            procedural_only_reply(self.profile, text, [], False, already_configured),
            (None, False),
        )
        self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, False))
        self.assertEqual(procedural_only_reply(self.profile, text, [], False, [{"role": "assistant", "content": "Hola, ¿en qué plataforma tienes interés?"}]), (None, False))

    def test_netflix_interest_and_payment_use_saved_replies(self):
        platform_prompt = [{"role": "assistant", "content": "Hola 👋\n¿En qué plataforma tienes interés?"}]
        netflix, handoff = procedural_only_reply(self.profile, "Netflix", [], True, platform_prompt)
        self.assertEqual(netflix, "Netflix mensual: $10.800.")
        self.assertFalse(handoff)

        interest = [{"role": "assistant", "content": netflix}]
        process, handoff = procedural_only_reply(self.profile, "Sí, me interesa", [], True, interest)
        self.assertEqual(process, "Proceso de compra.")
        self.assertFalse(handoff)

        payment, handoff = procedural_only_reply(
            self.profile,
            "Sí, envíame los medios de pago",
            [],
            True,
            [{"role": "assistant", "content": process}],
        )
        self.assertEqual(payment, "Medios de pago: ...")
        self.assertTrue(handoff)

        nequi, handoff = procedural_only_reply(
            self.profile,
            "Pásame el Nequi",
            [],
            True,
            [{"role": "assistant", "content": process}],
        )
        self.assertEqual(nequi, "Nequi: ...")
        self.assertTrue(handoff)

    def test_unrecognized_platform_answer_can_be_corrected_without_pausing_ai(self):
        prompt = {"role": "assistant", "content": "¿En qué plataforma tienes interés?"}
        typo = {"role": "user", "content": "Buena tarde, metflix"}
        self.assertEqual(
            procedural_only_reply(
                self.profile,
                typo["content"],
                [],
                True,
                [prompt, typo],
            ),
            (None, False),
        )
        corrected = {"role": "user", "content": "Netflix"}
        answer, handoff = procedural_only_reply(
            self.profile,
            corrected["content"],
            [],
            True,
            [prompt, typo, corrected],
        )
        self.assertEqual(answer, "Netflix mensual: $10.800.")
        self.assertFalse(handoff)

    def test_conversation_from_greeting_to_implicit_payment_request(self):
        history = []
        greeted = False
        turns = [
            ("Hola buenos días", "Hola 👋\n¿En qué plataforma tienes interés?", False),
            ("Netflix\nPor favor", "Netflix mensual: $10.800.", False),
            ("Sí por favor", "Proceso de compra.", False),
            ("A qué número ?", "Medios de pago: ...", True),
        ]
        for incoming, expected, expected_handoff in turns:
            with self.subTest(incoming=incoming):
                history.append({"role": "user", "content": incoming})
                answer, handoff = procedural_only_reply(
                    self.profile, incoming, [], greeted, history,
                )
                self.assertEqual(answer, expected)
                self.assertEqual(handoff, expected_handoff)
                history.append({"role": "assistant", "content": answer})
                greeted = True

    def test_payment_number_question_requires_offer_or_process(self):
        questions = [
            "A qué número ?", "¿A cuál número?", "A qué número por favor",
            "Sí, ¿a qué número?", "¿A qué número te envío?",
            "¿A cuál número te consigno la plata, por favor?",
        ]
        for question in questions:
            for previous in ("Netflix mensual: $10.800.", "Proceso de compra."):
                with self.subTest(question=question, previous=previous):
                    history = [{"role": "assistant", "content": previous}]
                    self.assertEqual(
                        procedural_only_reply(self.profile, question, [], True, history),
                        ("Medios de pago: ...", True),
                    )
            with self.subTest(question=question, previous="sin oferta"):
                self.assertEqual(
                    procedural_only_reply(self.profile, question, [], True, []),
                    (None, True),
                )

    def test_payment_number_question_does_not_repeat_sent_payment_details(self):
        for payment in ("Medios de pago: ...", "Nequi: ..."):
            with self.subTest(payment=payment):
                history = [
                    {"role": "assistant", "content": "Proceso de compra."},
                    {"role": "assistant", "content": payment},
                ]
                self.assertEqual(
                    procedural_only_reply(self.profile, "¿A qué número?", [], True, history),
                    (None, True),
                )

    def test_unrelated_number_questions_and_support_do_not_send_payment(self):
        history = [{"role": "assistant", "content": "Proceso de compra."}]
        for question in (
            "¿A qué número llamo?", "¿A qué número de soporte escribo?",
            "¿Qué número de cuenta tengo?", "¿Cuántas pantallas tengo?",
            "No puedo entrar a Netflix. ¿A qué número?",
            "ID de cuenta: 7378. ¿A qué número?", "Ya pagué. ¿A qué número?",
            "No quiero comprar, ¿a qué número?",
        ):
            with self.subTest(question=question):
                self.assertEqual(
                    procedural_only_reply(self.profile, question, [], True, history),
                    (None, True),
                )

    def test_implicit_payment_request_never_invents_missing_or_ambiguous_details(self):
        history = [{"role": "assistant", "content": "Proceso de compra."}]
        self.profile.quick_replies = [
            reply for reply in self.profile.quick_replies if reply["shortcut"] != "pago"
        ]
        self.assertEqual(
            procedural_only_reply(self.profile, "A qué número ?", [], True, history),
            (None, True),
        )
        self.profile.quick_replies.extend([
            {"shortcut": "pago", "body": "Pago A"},
            {"shortcut": "pagos", "body": "Pago B"},
        ])
        self.assertEqual(
            procedural_only_reply(self.profile, "A qué número ?", [], True, history),
            (None, True),
        )

    def test_multiple_platforms_use_only_approved_templates_and_keep_the_flow(self):
        self.profile.platform_prices = [
            {"key": "netflix", "name": "Netflix", "aliases": ["netflix"], "priceCop": 15000, "durationDays": 30, "enabled": True, "stockAvailable": True},
            {"key": "prime", "name": "Prime Video", "aliases": ["amazon", "prime video"], "priceCop": 9000, "durationDays": 30, "enabled": True, "stockAvailable": True},
            {"key": "disney", "name": "Disney", "aliases": ["disney"], "priceCop": 12000, "durationDays": 30, "enabled": True, "stockAvailable": True},
        ]
        self.profile.quick_replies.extend([
            {"shortcut": "prime", "body": "Prime Video por 30 días: $9.000."},
            {"shortcut": "disney", "body": "Disney por 30 días: $12.000."},
        ])
        answer, handoff = procedural_only_reply(self.profile, "Amazon y Netflix", [], True, [])
        self.assertFalse(handoff)
        self.assertEqual(answer, "Prime Video + Netflix: $24.000 COP por 30 días.")
        history = [{"role": "assistant", "content": "¡Buenos días! " + answer}]
        self.assertEqual(procedural_only_reply(self.profile, "Amazon y Netflix", [], True, history), (None, False))
        self.assertEqual(procedural_only_reply(self.profile, "Okay perfecto", [], True, history), ("Proceso de compra.", False))
        history.append({"role": "assistant", "content": "Proceso de compra."})
        self.assertEqual(procedural_only_reply(self.profile, "Me envías para enviar el dinero", [], True, history), ("Medios de pago: ...", True))
        self.assertEqual(procedural_only_reply(self.profile, "Netflix y Spotify", [], True, []), (None, True))
        three, handoff = procedural_only_reply(self.profile, "Netflix, Disney y Amazon", [], True, [])
        self.assertFalse(handoff)
        self.assertEqual(three, "Netflix + Disney + Prime Video: $36.000 COP por 30 días.")
        self.assertEqual(procedural_only_reply(self.profile, "Netflix, Disney, Amazon y HBO", [], True, []), (None, True))

    def test_new_platform_interest_is_not_mistaken_for_accepting_the_previous_offer(self):
        self.profile.quick_replies.append({"shortcut": "disney", "body": "Disney por 30 días: $12.000."})
        self.profile.platform_prices.append({"key": "disney", "name": "Disney", "aliases": [], "priceCop": 12000, "durationDays": 30, "enabled": True, "stockAvailable": True})
        history = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        self.assertEqual(procedural_only_reply(self.profile, "Me interesa Disney", [], True, history), ("Disney por 30 días: $12.000.", False))

    def test_disney_with_espn_is_the_same_configured_disney_product(self):
        self.profile.platform_prices.append({
            "key": "disney", "name": "Disney", "aliases": ["disney", "disney plus"],
            "priceCop": 12000, "durationDays": 30, "enabled": True, "stockAvailable": True,
        })
        self.profile.quick_replies.append({"shortcut": "disney", "body": "Disney: $12.000 COP por 30 días."})

        for text in ("Tienes Disney con ESPN?", "Quiero Disney+ con ESPN"):
            with self.subTest(text=text):
                self.assertEqual(
                    procedural_only_reply(self.profile, text, [], True, []),
                    ("Disney: $12.000 COP por 30 días.", False),
                )
        self.assertEqual(procedural_only_reply(self.profile, "Tienes Disney sin ESPN?", [], True, []), (None, True))

    def test_combo_uses_current_integer_prices_and_new_platform_aliases(self):
        self.profile.platform_prices = [
            {"key": "netflix", "name": "Netflix", "aliases": ["netflix"], "priceCop": 15000, "durationDays": 30, "enabled": True, "stockAvailable": True},
            {"key": "nuevo", "name": "Servicio Nuevo", "aliases": ["servicio nuevo", "novedad"], "priceCop": 9000, "durationDays": 30, "enabled": True, "stockAvailable": True},
        ]
        self.profile.quick_replies.append({"shortcut": "nuevo", "body": "Servicio Nuevo: $9.000 por 30 días."})
        answer = procedural_only_reply(self.profile, "Netflix + novedad", [], True, [])
        self.assertEqual(answer, ("Netflix + Servicio Nuevo: $24.000 COP por 30 días.", False))
        history = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        self.assertEqual(procedural_only_reply(self.profile, "Netflix + novedad", [], True, history), answer)
        self.profile.platform_prices[1]["priceCop"] = 10000
        self.assertEqual(procedural_only_reply(self.profile, "Netflix y novedad", [], True, [])[0], "Netflix + Servicio Nuevo: $25.000 COP por 30 días.")
        self.profile.platform_prices[1]["durationDays"] = 60
        self.assertIn("Netflix (30 días) + Servicio Nuevo (60 días)", procedural_only_reply(self.profile, "Netflix y novedad", [], True, [])[0])
        self.assertEqual(procedural_only_reply(self.profile, "Ya no tengo acceso a Netflix y novedad", [], True, []), (None, True))
        self.profile.platform_prices[1]["priceCop"] = True
        self.assertEqual(procedural_only_reply(self.profile, "Netflix y Servicio Nuevo", [], True, []), (None, True))
        self.profile.platform_prices[1]["priceCop"] = 10000
        self.profile.platform_prices[1]["enabled"] = False
        self.assertEqual(procedural_only_reply(self.profile, "Netflix y Servicio Nuevo", [], True, []), (None, True))

    def test_longer_platform_alias_does_not_quote_two_products(self):
        self.profile.platform_prices = [{"key": "internacional", "name": "Netflix Internacional", "aliases": ["netflix internacional"], "priceCop": 18000, "durationDays": 30, "enabled": True, "stockAvailable": True}]
        self.profile.quick_replies.append({"shortcut": "internacional", "body": "Netflix Internacional por $18.000, 30 días."})
        self.assertEqual(procedural_only_reply(self.profile, "Netflix internacional", [], True, []), ("Netflix Internacional por $18.000, 30 días.", False))

    def test_custom_shortcut_for_known_platform_is_not_a_second_product(self):
        self.profile.platform_prices = [{"key": "amazon_video", "name": "Prime Video", "aliases": ["prime video"], "priceCop": 9000, "durationDays": 30, "enabled": True, "stockAvailable": True}]
        self.profile.quick_replies.append({"shortcut": "amazon_video", "body": "Prime Video por $9.000, 30 días."})
        for query in ["Prime Video", "Amazon", "Prime"]:
            self.assertEqual(procedural_only_reply(self.profile, query, [], True, []), ("Prime Video por $9.000, 30 días.", False))

    def test_recent_support_and_existing_customer_examples_never_receive_prices(self):
        for text in ["Mi pantalla se encuentra bloqueada", "Sigo teniendo problemas con la pantalla", "Tengo un probemos con mi cuenta", "Te compré una pantalla de Prime Video", "Quiero comprar Netflix para revender", "Soy revendedora quiero comprar Netflix", "Tu vendes cuentas para revender", "Para cancelar el mes", "Quiero renovar Netflix", "En el anuncio decía 7mil para Netflix"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, True), text)
        self.assertEqual(procedural_only_reply(self.profile, "Ya tengo una cuenta y quiero comprar otra de Netflix", [], True, []), ("Netflix mensual: $10.800.", False))

    def test_recent_short_confirmations_and_payment_requests(self):
        offer = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        for text in ["Okay perfecto", "Okey perfecto", "Por fis", "Sí porfis"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, offer), ("Proceso de compra.", False), text)
        process = [{"role": "assistant", "content": "Proceso de compra."}]
        for text in ["Si porfa a donde puedo pagar", "Me envías para enviar el dinero", "El pago a este mismo número", "Te envío al mismo Nequi"]:
            for history in (offer, process):
                self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), ("Medios de pago: ...", True) if "Nequi" not in text else ("Nequi: ...", True), text)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, True), text)

    def test_unsupported_offers_handoff_and_safe_questions_need_approved_context(self):
        for text in ["Spotify", "Disney+", "Netflix y Prime", "Ya pagué"]:
            self.assertEqual(
                procedural_only_reply(self.profile, text, [], True, []),
                (None, True),
                text,
            )
        # Sin contexto aprobado no se permite respuesta abierta del modelo.
        self.assertEqual(
            procedural_only_reply(self.profile, "¿Cuántas pantallas?", [], True, []),
            (None, True),
        )
        approved_offer = [
            {"role": "assistant", "content": "¿En qué plataforma tienes interés?"},
            {"role": "user", "content": "Netflix"},
            {"role": "assistant", "content": "Netflix mensual: $10.800."},
        ]
        # Con una oferta del catálogo como contexto, la pregunta informativa
        # puede continuar al modelo, que solo recibe la guía aprobada.
        self.assertIsNone(
            procedural_only_reply(self.profile, "¿Cuántas pantallas?", [], True, approved_offer)
        )

    def test_missing_template_never_invents_a_message(self):
        self.profile.quick_replies = []
        answer, handoff = procedural_only_reply(self.profile, "Netflix", [], False, [])
        self.assertIsNone(answer)
        self.assertTrue(handoff)

    def test_images_are_silent_and_escalated(self):
        self.assertEqual(procedural_only_reply(self.profile, "Hola", ["image"], False), (None, True))

    def test_real_support_reports_never_receive_a_price(self):
        for text in [
            "tengo con uds Netflix y me acaba de salir este letrero",
            "Solo no ingresa", "Hace unos días no puedo ingresar",
            "Oye que pena es que no pude ingresar a esta",
            "Se me salió Disney", "Ya no tengo acceso a Netflix",
        ]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, True), text)

    def test_initial_information_and_screen_request_ask_for_platform_once(self):
        for text in ["Información", "Hola, quiero información", "Para una pantalla por favor", "Quisiera una cuenta porfa"]:
            answer, handoff = procedural_only_reply(self.profile, text, [], False, [])
            self.assertIn("plataforma", answer)
            self.assertFalse(handoff)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, False))

    def test_polite_and_elongated_interest_use_the_existing_process(self):
        history = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        for text in ["Porfa", "Por favor", "Siii dale", "Sii porfavor", "Sí señor", "Si claro"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), ("Proceso de compra.", False), text)
        self.assertEqual(procedural_only_reply(self.profile, "No me interesa", [], True, history), (None, True))

    def test_payment_variants_require_a_commercial_context(self):
        history = [{"role": "assistant", "content": "Proceso de compra."}]
        for text in ["Ah si tiene daviplata", "Tiene Davi plata?", "Consigno a este número?", "Me envías la cuánta porfa"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), ("Medios de pago: ...", True), text)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, True), text)
        # Pedir una cuenta después de la oferta aún puede significar la entrega.
        offer = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        self.assertEqual(procedural_only_reply(self.profile, "Me envías la cuenta porfa", [], True, offer), (None, True))

    def test_paid_customer_never_receives_a_fresh_price_or_payment_data(self):
        for text in ["Ya pagué Netflix", "Ya te envié el pago de Netflix", "Ya hice la transferencia por Nequi"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, []), (None, True), text)

    def test_time_greeting_prefix_does_not_erase_the_commercial_step(self):
        history = [{"role": "assistant", "content": "¡Buenas tardes! Netflix mensual: $10.800."}]
        self.assertEqual(procedural_only_reply(self.profile, "Netflix", [], True, history), (None, False))
        self.assertEqual(procedural_only_reply(self.profile, "Porfa", [], True, history), ("Proceso de compra.", False))
        history = [{"role": "assistant", "content": "¡Buenos días! Proceso de compra."}]
        self.assertEqual(procedural_only_reply(self.profile, "Nequi", [], True, history), ("Nequi: ...", True))

    def test_thanks_do_not_repeat_a_template_or_pause_the_flow(self):
        history = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        for text in ["Gracias", "Muchas gracias", "Muy amable", "Vale gracias"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), (None, False), text)

    def test_combo_question_uses_only_an_existing_approved_template(self):
        self.assertEqual(procedural_only_reply(self.profile, "Tienen combos?", [], True, []), (None, True))
        self.profile.quick_replies.append({"shortcut": "combos", "body": "Indica las aplicaciones que deseas combinar."})
        self.assertEqual(procedural_only_reply(self.profile, "Tienen combos?", [], True, []), ("Indica las aplicaciones que deseas combinar.", False))
        self.assertEqual(procedural_only_reply(self.profile, "Netflix y Prime", [], True, []), (None, True))

    def test_other_roles_are_unchanged(self):
        self.profile.role = "calificador"
        self.assertIsNone(procedural_only_reply(self.profile, "Netflix", [], False))

    def test_alternatives_never_quote_the_excluded_platforms(self):
        history = [{"role": "assistant", "content": "Netflix mensual: $10.800."}]
        for text in ["Qué más pantallas vendes aparte de Netflix y Disney", "Otras plataformas excepto Netflix", "Además de esas cuáles más vendes", "A parte de Disney y Netflix"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), (None, True), text)

    def test_natural_payment_requests_require_commercial_context(self):
        for text in ["Tienes llave?", "A dónde te giro", "Me regala por fa la llave para depositar", "Dónde puedo depositar", "Pa el pago"]:
            for previous in ["Netflix mensual: $10.800.", "Proceso de compra."]:
                answer, handoff = procedural_only_reply(self.profile, text, [], True, [{"role":"assistant", "content":previous}])
                self.assertEqual((answer, handoff), ("Medios de pago: ...", True), text)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, True), text)

    def test_payment_negation_and_existing_transfer_never_send_payment_details(self):
        history=[{"role":"assistant", "content":"Proceso de compra."}]
        for text in ["No me envíes la llave", "No quiero pagar por Nequi", "Ya te giré", "Ya deposité", "La llave no funciona", "Ya no tengo acceso a Netflix"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), (None, True), text)

    def test_waiting_preserves_flow_and_cannot_hide_support_or_payment(self):
        history=[{"role":"assistant", "content":"Netflix mensual: $10.800."}]
        for text in ["Ok dame un momento", "Espera", "Ya vuelvo", "Dame un minuto porfa"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), (None, False), text)
        self.assertEqual(procedural_only_reply(self.profile, "Espera, no puedo entrar a Netflix", [], True, history), (None, True))
        self.assertEqual(procedural_only_reply(self.profile, "Dame un momento, me pasas Nequi", [], True, history), ("Nequi: ...", True))

    def test_reactivation_is_manual_but_explicit_new_purchase_is_not(self):
        for text in ["Para hacer reactivar el Disney", "Quiero renovar Netflix", "Activar de nuevo Netflix"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, True), text)
        self.assertEqual(procedural_only_reply(self.profile, "Quiero comprar otra pantalla Netflix, no renovar", [], True), ("Netflix mensual: $10.800.", False))

    def test_chat_gpt_requires_approved_quick_reply(self):
        self.profile.platform_prices.append({"key": "chatgpt", "name": "ChatGPT", "aliases": [], "priceCop": 10000, "durationDays": 30, "enabled": True, "stockAvailable": True})
        self.assertEqual(procedural_only_reply(self.profile, "Quiero chat gpt", [], True), (None, True))
        self.profile.quick_replies.append({"shortcut":"chatgpt", "body":"Ficha aprobada de ChatGPT"})
        self.assertEqual(procedural_only_reply(self.profile, "Tienes GPT Plus", [], True), ("Ficha aprobada de ChatGPT", False))

    def test_redaction_marker_is_never_a_learned_customer_intent(self):
        self.profile.quick_replies.append({"shortcut":"enlace", "body":"Manual de acceso"})
        self.profile.learning_rules=[{"triggerPhrases":["dato de acceso oculto"], "action":"quick_reply", "quickReplyShortcut":"enlace"}]
        self.assertEqual(procedural_only_reply(self.profile, "dato de acceso oculto", [], True), (None, True))

    def test_incomplete_guide_fails_closed(self):
        self.profile.kb_text = START + "Guía incompleta"
        self.assertEqual(procedural_only_reply(self.profile, "Netflix", [], False), (None, True))

    def test_observed_netflix_typos_preserve_support_priority(self):
        for text in ["Netflis", "Veci me regalas una de neflitx"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True), ("Netflix mensual: $10.800.", False), text)
        for text in ["No puedo entrar a Netflis", "No tengo servicio de neflitx", "No quiero comprar Netflis"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, True), text)

    def test_cancelar_means_payment_only_after_offer_or_process(self):
        for text in ["Te cancelo al mismo número", "A q número te cancelo", "Y al mismo número te consigno"]:
            for previous in ["Netflix mensual: $10.800.", "Proceso de compra."]:
                history=[{"role":"assistant", "content":previous}]
                self.assertEqual(procedural_only_reply(self.profile, text, [], True, history), ("Medios de pago: ...", True), text)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, True), text)
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, [{"role":"assistant", "content":"Medios de pago: ..."}]), (None, True), text)
        for text in ["No te cancelo al mismo número", "Ya te cancelé, pásame Netflix", "Quiero cancelar Netflix"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True, [{"role":"assistant", "content":"Proceso de compra."}]), (None, True), text)

    def test_service_failures_never_become_platform_quotes(self):
        for text in ["No tengo servicio de Netflix desde anoche", "Netflix no me da inicio al perfil", "Netflix está desactivada", "Mi pantalla está desactivada"]:
            self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, True), text)
        self.assertEqual(procedural_only_reply(self.profile, "No tengo Netflix, quiero comprar una pantalla", [], True), ("Netflix mensual: $10.800.", False))


if __name__ == "__main__":
    unittest.main()
