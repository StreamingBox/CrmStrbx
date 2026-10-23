# 043 — Grupos de WhatsApp Web

**Requiere:** instancia de prueba con `WHATSAPP_TRANSPORT=web`, migraciones
aplicadas y un número de prueba con una sesión QR que pertenezca a uno o más
grupos de prueba. No usar grupos de clientes reales.

1. Abre la Bandeja y conecta/reconecta la sesión de prueba. Comprueba que los
   grupos existentes aparecen bajo **Grupos** sin mensajes históricos y no en
   **Chats**. Comprueba que los chats 1:1 siguen apareciendo bajo **Chats**.
2. Desde otro participante autorizado del grupo, envía texto y una imagen de
   prueba. Comprueba que ambos aparecen en el hilo del grupo, el texto no tiene
   prefijos y el autor se muestra cuando WhatsApp lo entrega.
3. Responde manualmente desde el CRM. Verifica que el mensaje llegue al grupo
   correcto, por la misma cuenta QR, y que la conversación permanezca única.
4. Envía texto e imagen manualmente desde WhatsApp Web en el teléfono vinculado.
   Comprueba que se sincronizan en el mismo hilo sin duplicados.
5. Comprueba que ningún grupo consume un número `Cliente #...`, aparece en
   Contactos/Pipeline o recibe una respuesta automática del agente.
6. Revisa el filtro **Todas**, los conteos de **Chats**/**Grupos** y los filtros
   **No leídas**/**Anuncios**.

**Degradación:** quita el grupo de la sesión o prueba un JID que no pertenezca a
esa cuenta; el CRM debe mostrar un error de envío y no transformar el JID en un
teléfono ni enviar a otro destinatario. Repite la prueba con un chat individual
para confirmar que el ruteo y la visualización previos no cambian.
