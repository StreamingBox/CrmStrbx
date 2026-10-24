# 056 — Bandeja ágil y selector de stickers importados

Carril ligero, escrito antes de implementar. Los arreglos de sincronización y
dependencias son exentos; el selector y la carga progresiva son comportamiento
nuevo. No se cambia el esquema ni la forma de eventos SSE publicados.

## Problema y evidencia inicial

El 24 de octubre de 2026 la base del CRM tarda unos 118 ms por viaje. La lista
completa contiene 1.009 conversaciones (unos 896 KB sin comprimir) y un hilo
grande contiene 601 mensajes. Eventos repetidos vuelven a pedir listas e hilos
completos; la sincronización vuelve a resolver e intentar insertar mensajes ya
guardados. La descarga multimedia no limita concurrencia. Existen 145 stickers
disponibles y nueve fallidos, pero el botón actual únicamente abre archivos.

## Comportamiento y aceptación

- Los eventos consecutivos se agrupan, hay una sola consulta de bandeja en
  vuelo y las actualizaciones normales solicitan solo cambios. Reconectar hace
  una reconciliación completa para recoger eliminaciones perdidas.
- Abrir un chat pide los 80 mensajes más recientes; se pueden cargar los
  anteriores conservando la posición. Cambiar de chat invalida peticiones viejas.
- Un botón Actualizar chat revisa hasta 100 mensajes de la conversación abierta
  por su propia línea QR, solicita historial a WhatsApp cuando se permite y
  refresca solo ese hilo. Una segunda pulsación no crea otro trabajo; se admiten
  como máximo dos sincronizaciones individuales por organización en paralelo.
- La sincronización identifica en lote los mensajes existentes antes de
  consultar sus contactos; conserva la idempotencia y revisa primero chats
  recientes o con no leídos. Los mensajes nuevos siguen entrando durante ella.
- La descarga de adjuntos tiene concurrencia limitada. La finalización actualiza
  el mensaje visible por SSE. Los archivos fallidos pueden recuperarse al abrirlos.
- El botón de stickers abre una cuadrícula de stickers de conversaciones
  sincronizadas del negocio, con vista previa y envío nativo por la línea del chat.
  Conserva una opción de importar WebP; no presenta el selector como un adjunto.
- Los stickers recibidos se muestran sin una tarjeta de documento. Un fallo
  de descarga ofrece reintento visible. Se conservan transparencia y animación.
- La selección, descarga y envío están autenticados y limitados a la organización;
  reenviar un sticker respeta sandbox, transporte, ventana y permisos existentes.
- La auditoría diferencia Node de dependencias y contrasta avisos con versiones
  reales. Cualquier cambio de dependencia pasa tipos, lint, pruebas y build.

## Alcance y decisiones

La colección inicial proviene de mensajes que WhatsApp permite sincronizar. La
biblioteca whatsapp-web.js instalada no ofrece una API pública para copiar los
paquetes o favoritos privados del teléfono; no se inventa esa compatibilidad.
No se migra la base a otro servidor ni se introduce Go sin evidencia de un cuello
de CPU. Se documentan los candidatos y el coste operativo de un servicio adicional.

## Revisión constitucional

Se conserva organization_id en cada consulta, publicación tras persistencia,
identificadores de WhatsApp únicos y aislamiento de sesiones. No se añade ningún
proveedor ni dependencia de runtime. Las pruebas funcionales usan archivos y
mensajes ficticios; la verificación productiva no envía mensajes a clientes.
