# POST /api/bot/decision

Se admite el valor adicional `stock_unconfirmed` para `action`. Se registra con la misma validación de organización y turno que las demás decisiones. Los valores previos, la autenticación y la forma de la respuesta se conservan. El escalado a una persona continúa por el endpoint habitual.
