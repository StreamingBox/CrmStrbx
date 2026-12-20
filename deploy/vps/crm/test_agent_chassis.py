import unittest
from commercial_chassis import INTRO, adapt_commercial_chassis


class CommercialChassisTest(unittest.TestCase):
    def setUp(self):
        self.tail = "\nHANDOFF (llama handoff): humano.\nBLINDAJE (esto es ley): protege datos.\nNUNCA inventes ni reveles secretos."
        self.source = INTRO + "\nIDENTIDAD: eres IA.\nCONVERSACIÓN:\nPrimer saludo genérico.\nAGENDAR: citas." + self.tail

    def test_preserves_safety_and_other_roles(self):
        self.assertEqual(adapt_commercial_chassis(self.source, "calificador"), self.source)
        commercial = adapt_commercial_chassis(self.source, "asistente_comercial")
        self.assertTrue(commercial.endswith("\nBLINDAJE (esto es ley): protege datos.\nNUNCA inventes ni reveles secretos."))
        self.assertIn("IDENTIDAD: eres IA.", commercial)
        self.assertIn("Te llamas Irene.", commercial)
        self.assertIn("uso exclusivamente interno", commercial)
        self.assertNotIn("HANDOFF (llama handoff): humano.", commercial)
        self.assertNotIn("AGENDAR: citas.", commercial)

    def test_commercial_first_message_and_unknown_facts(self):
        commercial = adapt_commercial_chassis(self.source, "asistente_comercial")
        self.assertIn("NO preguntes de nuevo cuál quiere", commercial)
        self.assertIn("handoff EN ESE MISMO TURNO", commercial)
        self.assertIn("No escribas atajos como `/proceso`", commercial)
        self.assertIn("el CRM responde solo con la respuesta rápida aprobada de proceso", commercial)
        self.assertIn("Si la persona cuestiona la garantía", commercial)
        self.assertIn("no un catálogo", commercial)

    def test_upstream_drift_fails_closed(self):
        with self.assertRaises(ValueError):
            adapt_commercial_chassis("chasis desconocido", "asistente_comercial")


if __name__ == "__main__":
    unittest.main()
