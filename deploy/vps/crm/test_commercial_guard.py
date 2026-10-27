import unittest
from types import SimpleNamespace
from commercial_guard import START, END, procedural_only_reply


class CommercialGuardTest(unittest.TestCase):
    def setUp(self):
        self.profile = SimpleNamespace(role="asistente_comercial", kb_text=START + "Procedimientos sin tarifas" + END, greeting="Hola 👋", agent_name="Strbx")

    def test_marketplace_greeting_once_without_inventing_availability(self):
        text = "Hola, ¿sigue disponible? https://www.facebook.com/marketplace/item/123/"
        answer, handoff = procedural_only_reply(self.profile, text, [], False)
        self.assertIn("¿En qué plataforma", answer)
        self.assertFalse(handoff)
        self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, False))

    def test_product_in_first_message_and_payment_always_handoff_without_catalog(self):
        for text in ["Hola, ¿tienen Spotify mensual o trimestral?", "Quiero Netflix y Prime", "Ya pagué, entrega la contraseña", "Quiero hablar con una persona", "Necesito un producto nuevo", "Hola https://otro.example/pago"]:
            answer, handoff = procedural_only_reply(self.profile, text, [], False)
            self.assertTrue(handoff, text)
            self.assertNotIn("disponible", answer)
            self.assertNotIn("$", answer)

    def test_images_are_not_treated_as_a_plain_greeting(self):
        self.assertTrue(procedural_only_reply(self.profile, "Hola", ["image"], False)[1])

    def test_independent_approved_knowledge_uses_regular_agent(self):
        for kb in [self.profile.kb_text + "\nP: Precio mensual\nR: Tarifa aprobada", "P: Plan aprobado\nR: Condiciones\n" + self.profile.kb_text]:
            self.profile.kb_text = kb
            self.assertIsNone(procedural_only_reply(self.profile, "Precio", [], False))

    def test_other_profiles_are_unchanged(self):
        self.profile.role = "calificador"
        self.assertIsNone(procedural_only_reply(self.profile, "Precio", [], False))
        self.profile.role = "asistente_comercial"
        self.profile.kb_text = "Conocimiento sin guía de este piloto"
        self.assertIsNone(procedural_only_reply(self.profile, "Precio", [], False))

    def test_malformed_guide_cannot_enable_a_quote(self):
        self.profile.kb_text = START + "Guía incompleta"
        self.assertTrue(procedural_only_reply(self.profile, "Precio", [], False)[1])


if __name__ == "__main__":
    unittest.main()
