# Intención de saludo

`marketplace_greeting` conserva organización, conversación, entrante inicial,
cuenta QR original, estado, intentos, próxima revisión, lease, saliente confirmado
y motivo de revisión. La conversación es su clave única; al eliminarla se elimina
la intención. Eliminar el saliente no permite repetir el saludo.

Estados: pending, sending, sent, skipped, needs_review. Un lease vencido de
sending pasa a needs_review; nunca vuelve solo a pending.

No modifica el contrato público del cerebro. La API interna de perfil añade
`marketplaceGreeting` con bandera, texto y número de casos para revisión.
