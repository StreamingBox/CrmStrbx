import { describe, expect, it } from "vitest";
import { esSolicitudSoporteCuenta } from "@/server/bot/support-intent";

describe("soporte detectado en la revisión de chats individuales", () => {
  it.each([
    "tengo con uds Netflix y me acaba de salir este letrero",
    "Hace unos días no puedo ingresar",
    "Oye que pena es que no pude ingresar a esta",
    "Solo no ingresa", "Se me salió Disney", "No me carga HBO",
    "No funciona Prime", "Ya no tengo acceso a Netflix",
    "Hola, necesito ayuda con mi cuenta. ID de cuenta: 7378. Plataforma: Amazon Prime Video",
    "Buenas tardes, mi pantalla se encuentra bloqueada y no entiendo porque",
    "Es que tengo un probemos con mi cuenta", "Sigo teniendo problemas con la pantalla",
    "Se cerró la pantalla, me puedes ayudar", "Sale que no es la contraseña",
    "La contraseña no es así", "No me está funcionando mi cuenta", "No me está funcionando Netflix",
    "No tengo servicio desde anoche", "No tenemos servicio de Netflix",
    "Netflix no me da inicio al perfil", "No me da inicio al perfil",
    "Amazon está desactivada", "La plataforma está desactivada",
    "Iba a ingresar a Amazon y me sale que está desactivada",
  ])("prioriza soporte antes de cualquier precio: %s", (text) => {
    expect(esSolicitudSoporteCuenta(text)).toBe(true);
  });
  it.each([
    "No tengo Netflix y quiero comprar una pantalla",
    "Hola busco Netflix", "Para una pantalla por favor",
    "Qué cuesta Disney", "Siii dale", "Ah si tiene daviplata",
    "Me envías la cuenta porfa", "Quiero información",
    "Estoy interesado en adquirir una pantalla de Netflix",
    "Quiero comprar Netflix y Disney", "Te envío al mismo Nequi?",
    "Te cancelo al mismo número", "No tengo Netflix y quisiera comprar",
  ])("no convierte consultas de venta en incidencias técnicas: %s", (text) => {
    expect(esSolicitudSoporteCuenta(text)).toBe(false);
  });
});
