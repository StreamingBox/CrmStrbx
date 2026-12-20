"""Regresiones de intención verificadas sin proveedor ni transporte real."""
import unittest
from types import SimpleNamespace
from commercial_guard import START, END, procedural_only_reply


class CommercialIntentsTest(unittest.TestCase):
    def setUp(self):
        self.profile = SimpleNamespace(role="asistente_comercial", kb_text=START + "Guía aprobada" + END,
            greeting="Hola, ¿en qué plataforma tienes interés?", agent_name="CRM", learning_rules=[],
            quick_replies=[{"shortcut": k, "body": b} for k, b in [
                ("netflix", "Netflix: $15.000 COP por 30 días."), ("max", "HBO/Max: $9.000 COP por 30 días."),
                ("prime", "Prime Video: $9.000 COP por 30 días."), ("confianza", "Proceso validado por el dueño."),
                ("proceso", "Realiza el pago y comparte el comprobante."), ("pago", "Medios de pago aprobados."),
                ("combos", "Indica las plataformas que quieres combinar.")]],
            platform_prices=[{"key": k, "name": n, "aliases": a, "priceCop": p, "durationDays": 30, "enabled": True, "stockAvailable": True}
                for k,n,a,p in [("netflix", "Netflix", ["netflix"], 15000), ("max", "HBO/Max", ["hbo", "max"], 9000),
                                ("prime", "Prime Video", ["prime", "amazon"], 9000)]])

    def ask(self, text, history=None):
        return procedural_only_reply(self.profile, text, [], True, history or [])

    def test_paid_or_receipt_beats_confidence_and_platform(self):
        previous = [{"role": "assistant", "content": "Netflix: $15.000 COP por 30 días."}]
        for text in ["Ya pagué Netflix, ¿es seguro?", "Comparto comprobante de pago para datos de cuenta",
                     "Hola! te acabo de enviar el soporte de Paramount", "Transferencia exitosa, Netflix"]:
            self.assertEqual(self.ask(text, previous), (None, True), text)
            self.assertEqual(self.ask(text), (None, True), text)

    def test_hbomax_combines_with_netflix(self):
        for text in ["Netflix y hbomax", "Quiero combo de Netflix y hbomax\nEs posible\n??"]:
            self.assertEqual(self.ask(text), ("Netflix + HBO/Max: $24.000 COP por 30 días.", False))

    def test_catalog_uses_only_configured_active_approved_prices(self):
        self.profile.platform_prices.extend([
            {"key": "inactive", "name": "Inactivo", "aliases": [], "priceCop": 8000, "durationDays": 30, "enabled": False, "stockAvailable": True},
            {"key": "no_reply", "name": "Sin plantilla", "aliases": [], "priceCop": 8000, "durationDays": 30, "enabled": True, "stockAvailable": True}])
        reply, handoff = self.ask("Cuáles tienes y precios")
        self.assertFalse(handoff)
        self.assertIn("Netflix: $15.000 COP por 30 días.", reply)
        self.assertIn("tarifas con stock confirmado", reply)
        self.assertNotIn("Inactivo", reply)
        self.assertNotIn("Sin plantilla", reply)
        self.profile.platform_prices[0]["priceCop"] = 16000
        self.assertIn("Netflix: $16.000 COP", self.ask("Qué plataformas manejas")[0])

    def test_catalog_does_not_keep_an_old_offer_for_payment(self):
        catalog = self.ask("Cuáles tienes y precios")[0]
        history = [{"role": "assistant", "content": "Netflix: $15.000 COP por 30 días."},
                   {"role": "assistant", "content": catalog}]
        self.assertEqual(self.ask("A qué número", history), (None, True))
        self.assertEqual(self.ask("Cuáles tienes y precios", history), (None, False))

    def test_different_duration_is_reviewed_without_monthly_offer(self):
        for text in ["Netflix por tres meses", "Spotify trimestral", "Netflix y Prime por 90 días", "Netflix por 3meses", "Netflix semanal", "Netflix por medio mes"]:
            reply, handoff = self.ask(text)
            self.assertTrue(handoff)
            self.assertIsNone(reply)
        self.assertEqual(self.ask("Netflix mensual"), ("Netflix: $15.000 COP por 30 días.", False))

    def test_product_details_only_reach_the_model_with_a_known_product(self):
        for text in ["Disney sirve en dos dispositivos?", "Netflix tiene la película?", "Netflix con anuncios?",
                     "La de Netflix es premium?"]:
            self.assertIsNone(self.ask(text), text)  # None entrega la pregunta informativa al LLM.
        # Sin plataforma ni contexto que permita resolver «sirve», no se abre
        # el modelo para que improvise a qué producto o servicio se refiere.
        self.assertEqual(self.ask("Sirve para televisor?"), (None, True))
        self.assertEqual(self.ask("Netflix tiene garantía?"), (None, True))

    def test_two_accounts_quote_and_acceptance_and_payment(self):
        expected = "Netflix: 2 cuentas independientes × $15.000 COP = $30.000 COP por 30 días. La disponibilidad puede cambiar al confirmar."
        self.assertEqual(self.ask("Quiero 2 cuentas de Netflix"), (expected, False))
        history = [{"role": "assistant", "content": expected}]
        self.assertEqual(self.ask("Dos cuentas de Netflix", history), (None, False))
        self.assertEqual(self.ask("Sí, me interesa", history), ("Realiza el pago y comparte el comprobante.", False))
        self.assertEqual(self.ask("A qué número", history), ("Medios de pago aprobados.", True))
        self.assertEqual(self.ask("Una cuenta de Netflix", history), ("Netflix: $15.000 COP por 30 días.", False))

    def test_screens_ask_clarification_before_multiplying(self):
        question = "Para Netflix, ¿quieres 2 cuentas independientes o usar una cuenta en 2 dispositivos?"
        self.assertEqual(self.ask("Cuánto valen dos pantallas de Netflix"), (question, False))
        history = [{"role": "assistant", "content": question}]
        self.assertIn("$30.000 COP", self.ask("Cuentas independientes", history)[0])
        self.assertEqual(self.ask("Sí", history), (None, True))
        self.assertEqual(self.ask("Una cuenta en dos dispositivos", history), (None, True))

    def test_quantities_are_bounded_exact_and_grounded(self):
        for text in ["11 cuentas de Netflix", "0 cuentas de Netflix", "-2 cuentas Netflix", "2.5 cuentas Netflix",
                     "2 o 3 cuentas Netflix", "Más de 10 cuentas Netflix", "Dos cuentas Netflix y Prime"]:
            self.assertEqual(self.ask(text), (None, True), text)
        self.profile.platform_prices = []
        self.assertEqual(self.ask("2 cuentas de Netflix"), (None, True))

    def test_unknown_combo_component_is_not_omitted(self):
        for text in ["Netflix y Prime y Servicio desconocido", "Servicio desconocido y Netflix y Prime"]:
            self.assertEqual(self.ask(text), (None, True), text)
        self.assertEqual(self.ask("2 cuentas de Netflix y Servicio desconocido"), (None, True))

    def test_quantity_does_not_hide_payment_or_interest(self):
        offered = self.ask("2 cuentas de Netflix")[0]
        history = [{"role": "assistant", "content": offered}]
        self.assertEqual(self.ask("Me pasas Nequi para las 2 cuentas de Netflix", history), ("Medios de pago aprobados.", True))
        self.assertEqual(self.ask("Me interesa comprar 2 cuentas de Netflix", history), ("Realiza el pago y comparte el comprobante.", False))
        self.assertEqual(self.ask("Me interesa solo una de Netflix", history), ("Netflix: $15.000 COP por 30 días.", False))
        self.assertEqual(self.ask("Deme una", history), ("Netflix: $15.000 COP por 30 días.", False))
        self.assertEqual(self.ask("Me regalas la llave para pagar las 2 cuentas de Netflix", history), ("Medios de pago aprobados.", True))
        for text in ["Deme una de Netflix y Servicio desconocido", "Una cuenta de Netflix y Servicio desconocido"]:
            self.assertEqual(self.ask(text, history), (None, True), text)

    def test_catalog_is_a_boundary_for_previous_quantity(self):
        quantity = self.ask("2 cuentas de Netflix")[0]
        catalog = self.ask("Cuáles tienes y precios")[0]
        history = [{"role": "assistant", "content": quantity}, {"role": "assistant", "content": catalog}]
        self.assertEqual(self.ask("2 cuentas de Netflix", history), (quantity, False))
        self.assertEqual(self.ask("Cuáles tienes y precios\nQuiero 2 cuentas de Netflix", history), (quantity, False))

    def test_ambiguous_ranges_negations_and_shared_accounts_are_manual(self):
        for text in ["Quiero entre 2 y 4 cuentas de Netflix", "Netflix por menos de 30 días", "Netflix por 15 o 30 días",
                     "Quiero 2 pantallas de Netflix, no independientes", "Dos cuentas de Netflix compartidas"]:
            self.assertEqual(self.ask(text), (None, True), text)

    def test_combo_courtesy_and_configured_duration_are_allowed(self):
        for text in ["Netflix y Prime, gracias", "Netflix y Prime, por 30 días", "Netflix y Prime, ¿están disponibles?"]:
            self.assertEqual(self.ask(text), ("Netflix + Prime Video: $24.000 COP por 30 días.", False), text)

    def test_future_receipt_is_not_a_reported_payment(self):
        history = [{"role": "assistant", "content": "Netflix: $15.000 COP por 30 días."}]
        self.assertEqual(self.ask("Sí, te envío el comprobante después de pagar", history), ("Realiza el pago y comparte el comprobante.", False))

    def test_catalog_never_includes_explicit_exclusions(self):
        reply, handoff = self.ask("Qué plataformas tienes excepto Netflix")
        self.assertFalse(handoff)
        self.assertIn("HBO/Max", reply)
        self.assertIn("Prime Video", reply)
        self.assertNotIn("Netflix", reply)

    def test_support_keeps_priority_over_all_new_paths(self):
        for text in ["No puedo entrar a hbomax, qué plataformas tienes", "Ya no tengo acceso a Netflix, dos cuentas",
                     "Necesito ayuda con mi cuenta, cuáles tienes y precios"]:
            self.assertEqual(self.ask(text), (None, True), text)


if __name__ == "__main__":
    unittest.main()
