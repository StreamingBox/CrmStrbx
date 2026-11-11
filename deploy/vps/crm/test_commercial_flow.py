"""Integración del turno Nea 2.0.2 DESPUÉS de ejecutar patch_agent.py.

En la imagen, con este archivo copiado, ejecutar desde cualquier directorio:
    PYTHONPATH=/app python -B /tmp/strbx-agent-build/test_commercial_flow.py -v

Recorre handle_flush -> run_turn -> perfil/guard -> envío/handoff/historial.
No sustituye la orquestación, el guard, el prompt ni ToolRuntime. Inyecta CRM
ficticio, MemoryStore y un LLM que falla ante cualquier llamada. HTTP y sockets
quedan bloqueados durante cada prueba. No instancia Settings ni lee .env,
credenciales, BD o WhatsApp. Requiere los módulos y dependencias de la imagen;
una importación o un parche faltante es un ERROR, nunca un skip.

Es integración del agente con adaptadores simulados, no E2E del CRM/transporte.
No modifica /app ni aplica el parche. También puede correr contra una copia
aislada del paquete app añadiendo su directorio padre a PYTHONPATH.
"""
from __future__ import annotations

import asyncio
from copy import deepcopy
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from app.crm import CrmConflict, CrmError
from app.profile import ProfileProvider
from app.state import AppContext, InboundMessage, MemoryStore
from app.turn import handle_flush


# Importes, textos e identidades exclusivamente ficticios. Los esperados son
# literales de la spec086: no se calculan llamando al helper que se comprueba.
ORG = ("org_flow_test", "flow-test")
IDENTITY = "bsuid:TEST.commercial-flow"
CONVERSATION = "cv_flow_test"
NETFLIX = "Netflix: $15.000 COP por 30 días."
QUANTITY = (
    "Netflix: 2 cuentas independientes × $15.000 COP = $30.000 COP por 30 días. "
    "La disponibilidad puede cambiar al confirmar."
)
PROCESS = "Realiza el pago y comparte el comprobante."
PAYMENT = "Medios de pago de prueba: solicita al dueño la referencia TEST-PAGO."
CATALOG = (
    "Estas son las tarifas con stock confirmado:\n"
    "• HBO/Max: $9.000 COP por 30 días.\n"
    "• Netflix: $15.000 COP por 30 días.\n"
    "• Prime Video: $9.000 COP por 30 días.\n"
    "¿Qué plataforma te interesa?"
)


def profile_payload():
    return {
        "profile": {
            "name": "Agente de prueba",
            "role": "asistente_comercial",
            "greeting": "Hola, ¿en qué plataforma tienes interés?",
            "tools": ["escalar"],
        },
        # Marcadores literales: comprobar también la activación real del guard.
        "kb": "[GUIA_DE_PROCEDIMIENTO_COMERCIAL]\nGuía aprobada de prueba.\n[/GUIA_DE_PROCEDIMIENTO_COMERCIAL]",
        "quickReplies": [
            {"shortcut": shortcut, "body": body}
            for shortcut, body in (
                ("netflix", NETFLIX),
                ("max", "HBO/Max: $9.000 COP por 30 días."),
                ("prime", "Prime Video: $9.000 COP por 30 días."),
                ("confianza", "Proceso validado por el dueño."),
                ("proceso", PROCESS),
                ("pago", PAYMENT),
                ("disney", "Disney inactivo: no debe aparecer."),
            )
        ],
        "platformPrices": [
            {"key": key, "name": name, "aliases": aliases, "priceCop": price,
             "durationDays": 30, "enabled": enabled, "stockAvailable": enabled}
            for key, name, aliases, price, enabled in (
                ("netflix", "Netflix", ["netflix"], 15000, True),
                ("max", "HBO/Max", ["hbo", "max"], 9000, True),
                ("prime", "Prime Video", ["prime", "amazon"], 9000, True),
                ("disney", "Disney inactivo", ["disney"], 12000, False),
                ("sin_plantilla", "Sin plantilla aprobada", ["sin plantilla"], 8000, True),
            )
        ],
        "learningRules": [],
    }


class ForbiddenLLM:
    def __init__(self):
        self.calls = 0

    async def complete(self, *args, **kwargs):
        self.calls += 1
        raise AssertionError("El flujo comercial determinista intentó llamar al LLM")


class FakeCRM:
    """Solo simula la frontera del CRM; conserva mensajes y orden de efectos."""

    supports_agenda_v2 = False
    supports_coordination = False

    def __init__(self, with_recent=True):
        self.payload = profile_payload()
        self.with_recent = with_recent
        self.recent = []
        self.sent = []
        self.send_attempts = []
        self.decisions = []
        self.handoffs = []
        self.events = []
        self.context_reads = 0
        self.profile_reads = 0
        self.typing = []
        self.ai_enabled = True
        self.window_open = True
        self.profile_fails = False
        self.send_conflict = None

    async def get_context(self, identity):
        assert identity == IDENTITY
        self.context_reads += 1
        context = {
            "conversation": {"id": CONVERSATION, "aiEnabled": self.ai_enabled,
                             "windowOpen": self.window_open, "channel": "whatsapp"},
            "contact": {"name": "Cliente ficticio", "ficha": {}},
            "lead": {"stageName": "Nuevo", "nextStages": []},
        }
        if self.with_recent:
            context["recentMessages"] = deepcopy(self.recent[-30:])
        return context

    async def get_profile(self):
        self.profile_reads += 1
        if self.profile_fails:
            raise CrmError("Perfil ficticio no disponible")
        return deepcopy(self.payload)

    async def post_typing(self, conversation_id):
        assert conversation_id == CONVERSATION
        self.typing.append(conversation_id)

    async def record_decision(self, conversation_id, action):
        assert conversation_id == CONVERSATION
        self.decisions.append(action)
        self.events.append(("decision", action))

    async def send_message(self, conversation_id, text):
        assert conversation_id == CONVERSATION
        self.send_attempts.append(text)
        if self.send_conflict:
            self.events.append(("rejected", text))
            raise CrmConflict(self.send_conflict)
        assert self.ai_enabled and self.window_open, "Envío posterior a la pausa"
        self.sent.append(text)
        self.recent.append({"role": "assistant", "content": text})
        self.events.append(("send", text))
        return {"id": f"msg_out_{len(self.sent)}"}

    async def post_handoff(self, conversation_id, reason):
        assert conversation_id == CONVERSATION
        self.handoffs.append(reason)
        self.events.append(("handoff", reason))
        self.ai_enabled = False


class Flow:
    def __init__(self, with_recent=True):
        self.crm = FakeCRM(with_recent)
        # Fake de persistencia proporcionado por Nea: mismas columnas y modelos.
        self.store = MemoryStore()
        self.llm = ForbiddenLLM()
        self.sequence = 0
        self.ctx = AppContext(
            settings=SimpleNamespace(
                allowed_identities={IDENTITY}, tester_identities=set(),
                agent_name="Agente de prueba", agent_timezone="America/Bogota",
                history_window=40, stall_max_turns=50, stall_filler_streak=50,
                stall_cooldown_hours=24, cloud_mode=False, followup_hours=24,
            ),
            store=self.store, crm=self.crm, llm=self.llm,
            profile=ProfileProvider(self.crm, default_name="Agente de prueba"),
            organizacion=ORG, agenda_enabled=False,
        )

    async def receive(self, *texts):
        """Una llamada equivale a un despacho, con uno o varios entrantes."""
        inbound = []
        for text in texts:
            self.sequence += 1
            self.crm.recent.append({"role": "user", "content": text})
            inbound.append(InboundMessage(
                wa_message_id=f"msg_in_{self.sequence}", identity=IDENTITY,
                type="text", text=text, channel="whatsapp",
            ))
        # El wrapper de producción traga errores por defecto: hacerlos visibles.
        await asyncio.wait_for(handle_flush(
            self.ctx, IDENTITY, inbound, crm_conversation_id=CONVERSATION,
            propagate_errors=True,
        ), timeout=5)

    async def conversation(self):
        return await self.store.get_or_create_conversation(IDENTITY, *ORG)


class CommercialFlowTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.flows = []
        self.network_guards = []
        # No se parchea ninguna función del agente. Se cierran las salidas de
        # red incluso si una regresión intenta saltarse nuestros adaptadores.
        for target in (
            "httpx.Client.send", "httpx.AsyncClient.send",
            "socket.create_connection", "socket.getaddrinfo",
            "socket.socket.connect", "socket.socket.connect_ex",
        ):
            guard = patch(target, side_effect=AssertionError("Red real prohibida en test"))
            self.network_guards.append(guard.start())
            self.addCleanup(guard.stop)

    def tearDown(self):
        # Detecta llamadas incluso si alguna capa captura su AssertionError.
        for guard in self.network_guards:
            guard.assert_not_called()
        for flow in self.flows:
            self.assertEqual(flow.llm.calls, 0, "Se llamó al LLM")
            self.assertEqual(flow.store.pending_sends, {})
            self.assertEqual(flow.ctx.turn_locks, {})
            self.assertEqual(flow.ctx.turn_lock_users, {})

    def flow(self, with_recent=True):
        flow = Flow(with_recent)
        self.flows.append(flow)
        return flow

    async def assert_handoff_silent(self, flow, *texts):
        sent = list(flow.crm.sent)
        attempts = list(flow.crm.send_attempts)
        assistant = [m.content for m in flow.store.messages if m.role == "assistant"]
        handoffs = len(flow.crm.handoffs)
        await flow.receive(*texts)
        self.assertEqual(flow.crm.sent, sent)
        self.assertEqual(flow.crm.send_attempts, attempts)
        self.assertEqual([m.content for m in flow.store.messages if m.role == "assistant"], assistant)
        self.assertEqual(flow.crm.handoffs[handoffs:], ["modelo"])
        self.assertEqual(flow.crm.events[-2:], [("decision", "policy_handoff"), ("handoff", "modelo")])
        self.assertFalse(flow.crm.ai_enabled)
        conv = await flow.conversation()
        self.assertEqual(conv.phase, "cerrada")
        self.assertIsNone(conv.followup_due_at)
        self.assertEqual(flow.store.messages[-1].role, "user")
        self.assertEqual(flow.store.messages[-1].content, "\n".join(texts))

    async def test_catalogo_netflix_dos_cuentas_proceso_pago(self):
        # recentMessages del CRM y fallback a BotMessage de MemoryStore.
        for with_recent in (True, False):
            with self.subTest(recentMessages=with_recent):
                flow = self.flow(with_recent)
                expected_history = []
                steps = (
                    ("Cuáles tienes y precios", CATALOG),
                    ("Netflix", NETFLIX),
                    ("Quiero 2 cuentas de Netflix", QUANTITY),
                    ("Sí, me interesa", PROCESS),
                    ("A qué número", PAYMENT),
                )
                for index, (question, answer) in enumerate(steps, 1):
                    await flow.receive(question)
                    expected_history.extend([("user", question), ("assistant", answer)])
                    self.assertEqual([(m.role, m.content) for m in flow.store.messages], expected_history)
                    self.assertEqual(flow.crm.sent, [step[1] for step in steps[:index]])
                    self.assertEqual(flow.crm.profile_reads, index)
                    self.assertEqual(flow.crm.context_reads, index)
                    self.assertEqual(len(flow.crm.typing), index)
                    conv = await flow.conversation()
                    self.assertTrue(conv.greeted)
                    self.assertEqual(conv.crm_conversation_id, CONVERSATION)
                    self.assertEqual((conv.organization_id, conv.organization_slug), ORG)
                    self.assertIsNotNone(conv.last_inbound_at)
                    if index < len(steps):
                        self.assertEqual(flow.crm.handoffs, [])
                        self.assertEqual(conv.phase, "descubrimiento")
                        self.assertIsNotNone(conv.followup_due_at)
                self.assertEqual(flow.crm.decisions, ["policy_reply"] * 4 + ["policy_handoff"])
                self.assertEqual(flow.crm.events[-3:], [
                    ("decision", "policy_handoff"), ("send", PAYMENT), ("handoff", "modelo"),
                ])
                self.assertEqual(flow.crm.handoffs, ["modelo"])
                self.assertFalse(flow.crm.ai_enabled)
                self.assertEqual(conv.phase, "cerrada")
                self.assertIsNone(conv.followup_due_at)
                self.assertEqual(flow.store.processed, {f"msg:{ORG[0]}:msg_in_{i}" for i in range(1, 6)})
                self.assertEqual([m.wa_message_id for m in flow.store.messages if m.role == "user"],
                                 [f"msg_in_{i}" for i in range(1, 6)])
                # Un entrante posterior al handoff no reanuda venta ni duplica pago.
                before = list(flow.store.messages)
                await flow.receive("Ya pagué Netflix, ¿es seguro?")
                self.assertEqual(flow.store.messages, before)
                self.assertEqual(flow.crm.sent, [step[1] for step in steps])
                self.assertEqual(flow.crm.handoffs, ["modelo"])
                self.assertEqual(len(flow.crm.decisions), 5)

    async def test_pago_reportado_y_soporte_prevalecen_sobre_venta(self):
        cases = (
            "Hola, ya pagué Netflix, ¿es seguro?",
            "Transferencia exitosa, Netflix, dos cuentas",
            "Comparto comprobante de pago para datos de cuenta",
            "Hola! te acabo de enviar el soporte de Paramount",
            "Ya no tengo acceso a Netflix, dos cuentas",
            "No puedo entrar a hbomax, qué plataformas tienes",
            "Necesito ayuda con mi cuenta, cuáles tienes y precios",
        )
        for with_recent in (True, False):
            for stage in ("nuevo", "cantidad", "proceso"):
                for text in cases:
                    with self.subTest(recentMessages=with_recent, stage=stage, text=text):
                        flow = self.flow(with_recent)
                        if stage != "nuevo":
                            await flow.receive("Quiero 2 cuentas de Netflix")
                            self.assertEqual(flow.crm.sent, [QUANTITY])
                        if stage == "proceso":
                            await flow.receive("Sí, me interesa")
                            self.assertEqual(flow.crm.sent, [QUANTITY, PROCESS])
                        await self.assert_handoff_silent(flow, text)

    async def test_rafaga_con_pago_o_soporte_no_se_cotiza_por_ultimo_texto(self):
        for first in ("Ya pagué", "Ya no tengo acceso a Netflix"):
            for with_recent in (True, False):
                with self.subTest(first=first, recentMessages=with_recent):
                    flow = self.flow(with_recent)
                    await self.assert_handoff_silent(flow, first, "Quiero 2 cuentas de Netflix")
                    self.assertEqual(flow.store.processed, {
                        f"msg:{ORG[0]}:msg_in_1", f"msg:{ORG[0]}:msg_in_2",
                    })

    async def test_contexto_crm_prevalece_sobre_despacho_y_memoria_local(self):
        flow = self.flow()
        # Tras un reinicio local, el CRM conserva una oferta que Nea no recuerda.
        flow.crm.recent.append({"role": "assistant", "content": QUANTITY})
        await flow.receive("Sí, me interesa")
        self.assertEqual(flow.crm.sent, [PROCESS])
        # Una ráfaga del CRM contiene un pago anterior al último mensaje del
        # despacho. La orquestación debe unir esa cola antes de aplicar el guard.
        flow.crm.recent.append({"role": "user", "content": "Ya pagué Netflix"})
        await self.assert_handoff_silent(flow, "¿Es seguro?")

    async def test_repeticiones_son_silencio_y_no_handoff(self):
        for with_recent in (True, False):
            for question, answer, repeat in (
                ("Cuáles tienes y precios", CATALOG, "Cuáles tienes y precios"),
                ("Quiero 2 cuentas de Netflix", QUANTITY, "Dos cuentas de Netflix"),
                ("Sí, me interesa", PROCESS, "Sí"),
            ):
                with self.subTest(recentMessages=with_recent, question=question):
                    flow = self.flow(with_recent)
                    if answer == PROCESS:
                        await flow.receive("Quiero 2 cuentas de Netflix")
                    await flow.receive(question)
                    self.assertEqual(flow.crm.sent[-1], answer)
                    before = list(flow.crm.sent)
                    await flow.receive(repeat)
                    self.assertEqual(flow.crm.sent, before)
                    self.assertEqual(flow.crm.decisions[-1], "policy_silent")
                    self.assertEqual(flow.crm.handoffs, [])
                    self.assertTrue(flow.crm.ai_enabled)
                    self.assertEqual(flow.store.messages[-1].content, repeat)
                    self.assertIsNone((await flow.conversation()).followup_due_at)

    async def test_catalogo_repetido_no_bloquea_siguiente_pedido_de_cuentas(self):
        # Regresión de integración: después de un silencio, recentMessages
        # conserva el entrante repetido antes del NUEVO pedido. No ocultar el
        # defecto usando únicamente el último texto o borrando el historial.
        for with_recent in (True, False):
            with self.subTest(recentMessages=with_recent):
                flow = self.flow(with_recent)
                await flow.receive("Cuáles tienes y precios")
                await flow.receive("Cuáles tienes y precios")
                self.assertEqual(flow.crm.sent, [CATALOG])
                self.assertEqual(flow.crm.decisions[-1], "policy_silent")
                await flow.receive("Quiero 2 cuentas de Netflix")
                self.assertEqual(flow.crm.sent, [CATALOG, QUANTITY],
                                 f"Decisiones: {flow.crm.decisions}; handoffs: {flow.crm.handoffs}")
                self.assertEqual(flow.crm.handoffs, [])

    async def test_catalogo_no_autoriza_pago_de_oferta_anterior(self):
        flow = self.flow()
        await flow.receive("Netflix")
        await flow.receive("Cuáles tienes y precios")
        self.assertEqual(flow.crm.sent, [NETFLIX, CATALOG])
        await self.assert_handoff_silent(flow, "A qué número")

    async def test_tarifa_actualizada_y_fallo_perfil_sin_precio_cacheado(self):
        flow = self.flow()
        await flow.receive("Cuáles tienes y precios")
        self.assertEqual(flow.crm.sent, [CATALOG])
        flow.crm.payload["platformPrices"][0]["priceCop"] = 18000
        await flow.receive("Quiero 2 cuentas de Netflix")
        self.assertEqual(flow.crm.sent[-1],
                         "Netflix: 2 cuentas independientes × $18.000 COP = $36.000 COP por 30 días. "
                         "La disponibilidad puede cambiar al confirmar.")
        self.assertEqual(flow.crm.profile_reads, 2)
        flow.crm.profile_fails = True
        await self.assert_handoff_silent(flow, "Cuáles tienes y precios")
        self.assertEqual(flow.crm.profile_reads, 3)

    async def test_pago_rechazado_por_turno_obsoleto_no_pausa_ni_persiste_salida(self):
        flow = self.flow()
        await flow.receive("Quiero 2 cuentas de Netflix")
        await flow.receive("Sí, me interesa")
        flow.crm.send_conflict = "message_limit"
        await flow.receive("A qué número")
        self.assertEqual(flow.crm.send_attempts, [QUANTITY, PROCESS, PAYMENT])
        self.assertEqual(flow.crm.sent, [QUANTITY, PROCESS])
        self.assertEqual(flow.crm.events[-2:], [("decision", "policy_handoff"), ("rejected", PAYMENT)])
        self.assertEqual(flow.crm.handoffs, [])
        self.assertTrue(flow.crm.ai_enabled)
        self.assertEqual([m.content for m in flow.store.messages if m.role == "assistant"], [QUANTITY, PROCESS])
        conv = await flow.conversation()
        self.assertEqual(conv.phase, "descubrimiento")
        self.assertIsNone(conv.followup_due_at)

    async def test_gates_ia_pausada_y_ventana_cerrada(self):
        for field in ("ai_enabled", "window_open"):
            with self.subTest(gate=field):
                flow = self.flow()
                setattr(flow.crm, field, False)
                await flow.receive("Cuáles tienes y precios")
                self.assertEqual(flow.crm.context_reads, 1)
                self.assertEqual(flow.crm.profile_reads, 0)
                self.assertEqual(flow.crm.events, [])
                self.assertEqual(flow.crm.send_attempts, [])
                self.assertEqual(flow.crm.typing, [])
                self.assertEqual(flow.store.messages, [])
                self.assertEqual(flow.store.processed, set())


if __name__ == "__main__":
    unittest.main()
