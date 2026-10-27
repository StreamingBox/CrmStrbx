import unittest
from types import SimpleNamespace
from commercial_guard import START, END, procedural_only_reply


class CommercialGuardTest(unittest.TestCase):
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
        )

    def test_marketplace_greeting_once(self):
        text = "Hola, ¿sigue disponible? https://www.facebook.com/marketplace/item/123/"
        answer, handoff = procedural_only_reply(self.profile, text, [], False)
        self.assertIn("¿En qué plataforma", answer)
        self.assertFalse(handoff)
        self.assertEqual(procedural_only_reply(self.profile, text, [], True), (None, False))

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

    def test_other_platforms_and_unrecognized_messages_are_silent_and_handoff(self):
        for text in ["Spotify", "Disney+", "Netflix y Prime", "¿Cuántas pantallas?", "Ya pagué"]:
            self.assertEqual(
                procedural_only_reply(self.profile, text, [], True, []),
                (None, True),
                text,
            )

    def test_missing_template_never_invents_a_message(self):
        self.profile.quick_replies = []
        answer, handoff = procedural_only_reply(self.profile, "Netflix", [], False, [])
        self.assertIsNone(answer)
        self.assertTrue(handoff)

    def test_images_are_silent_and_escalated(self):
        self.assertEqual(procedural_only_reply(self.profile, "Hola", ["image"], False), (None, True))

    def test_other_roles_are_unchanged(self):
        self.profile.role = "calificador"
        self.assertIsNone(procedural_only_reply(self.profile, "Netflix", [], False))

    def test_incomplete_guide_fails_closed(self):
        self.profile.kb_text = START + "Guía incompleta"
        self.assertEqual(procedural_only_reply(self.profile, "Netflix", [], False), (None, True))


if __name__ == "__main__":
    unittest.main()
