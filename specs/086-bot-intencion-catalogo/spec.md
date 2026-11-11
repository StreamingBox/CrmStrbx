# Mejoras del bot a partir de la auditoría histórica

Fecha: 2026-11-11. Versión objetivo: 1.10.91. Carril ligero: comportamiento
nuevo usando los DTO/tablas existentes, sin migraciones ni contratos publicados nuevos.
Autorización: el propietario solicita implementar las recomendaciones de la auditoría.

## Comportamiento y aceptación

- Soporte, comprobante y pago ya realizado tienen prioridad sobre confianza,
  catálogo, oferta y saludo. Nunca se confirma pago ni se entregan credenciales.
- HBO/Max reconoce también `hbomax`. Un combo completo reconocido usa los precios
  aprobados; un pedido incompleto no se presenta como cotización completa.
- Las preguntas generales de plataformas/precios reciben catálogo de tarifas
  activas con respuesta comercial válida, duración y aviso de disponibilidad
  pendiente de confirmar. El catálogo no afirma stock ni usa precios históricos.
- Una duración explícita distinta de la tarifa aprobada se deriva a revisión
  sin cotizar otra duración. Preguntas de modalidad, contenido o compatibilidad
  sin ficha aprobada se derivan sin contestar con un precio que no las resuelva.
- Pedidos explícitos de 2–10 cuentas independientes de una plataforma se cotizan
  multiplicando precio aprobado, con desglose unitario y duración. `Pantallas`
  múltiples requiere aclarar cuentas independientes frente a dispositivos.
  Cantidades/duraciones fuera de alcance, ambiguas o de varios productos pasan
  al dueño. La oferta de cantidad participa en proceso/pago y deduplicación.
- El aprendizaje sigue leyendo solo el día anterior de Bogotá, sin grupos,
  personales, revendedores ni sistema. Selecciona hasta 12 ejemplos variados,
  incluyendo consultas sin respuesta humana como observaciones, sin inventar
  evidencia de respuesta. Una regla exige ejemplo real con respuesta del dueño.
  Mantiene una llamada de IA con máximo 750 tokens de salida y un intento.
- Reforzar depuración de datos de acceso antes de alimentar el análisis.
  Las propuestas existentes no se aprueban en bloque.

## Límites y comprobaciones

Se conservan exclusiones, ausencia, control humano, origen de línea, límites de
recuperación y deduplicación. No se automatiza soporte ni se inventan condiciones
de dispositivos, garantía, país, plazos, descuentos, stock o modalidades.
No se reenvían conversaciones antiguas. No se amplía el corpus enviado al modelo
al histórico completo. No se ejecuta un análisis de pago durante la verificación.

Verificar regresiones con funciones puras y transporte simulado: pagos mixtos,
soporte, alias/combos, catálogo, duración, aclaración de pantallas, cantidad,
proceso/pago posterior y diversidad/presupuesto del muestreo. Pasar tipos, lint,
suite existente y build. Desplegar app y agente; comprobar salud y decisiones
del contenedor sin enviar mensajes a clientes reales.

## Evidencia de verificación

- 57 pruebas de reglas comerciales y 10 de orquestación real del agente con
  CRM, persistencia y LLM simulados; ningún mensaje real ni llamada al modelo.
- Tipos, lint y compilación Next correctos. Suite general: 173 archivos aprobados;
  dos expectativas antiguas del filtro de ocultos se actualizaron. Las 104
  comprobaciones dirigidas, incluidas esas dos, pasaron después del ajuste.
- Vista previa de las consultas reales para el 10/11/2026: 58 candidatos,
  558 mensajes, 12 muestras variadas, 5 con evidencia humana y 7 observaciones
  sin ella. JSON de ejemplos: 6.267 caracteres. Solo SELECT; sin consumir IA,
  crear ejecuciones de aprendizaje ni aprobar propuestas.
