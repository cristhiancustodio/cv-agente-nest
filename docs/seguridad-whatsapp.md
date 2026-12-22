# Reporte de seguridad: WhatsApp (y lo que alcanza a web y Telegram)

Fecha: 2026-12-21. Alcance: el código de la fase 3 y lo existente que se cruzó al revisarlo.

## Cómo se probó

| Prueba | Qué fue real | Qué fue simulado |
|---|---|---|
| Unitarias y e2e (`npm test`, `npm run test:e2e`) | La app y sus reglas | Redis, base de datos, modelo, Meta |
| Simulación de ataques | App compilada, cola BullMQ y scripts Lua sobre Redis local | Base de datos, modelo, Meta |
| 9 preguntas hostiles | `gpt-4.1-mini` con el prompt real | La tool del CV (no envió nada) |

**No probado:** nada contra Meta (faltan credenciales) ni contra la base de Supabase (la migración no está aplicada). Las preguntas hostiles son una muestra de un intento cada una: un modelo puede responder distinto otra vez.

## Cómo sí lo pueden romper

Ordenado por lo que conviene atender primero.

| # | Gravedad | Qué puede pasar | Estado | Arreglo posible |
|---|---|---|---|---|
| 1 | **Alta** | El agente entrega tu teléfono personal (+51…) a quien lo pida. Probado con el modelo real. Está en `knowledge/profile.json` y el prompt lo incluye | Abierto: es tu decisión | Quitar `telefono` de `buildKnowledge` |
| 2 | **Media** | **Agotar tus 1.000 respuestas gratis.** Los avisos a desconocidos tienen tope de 50 al día: 1.500 al mes si alguien insiste con muchas cuentas. Probado: 60 desconocidos recibieron 47 avisos (ese día ya iban 3) | Abierto | Bajar `UNREGISTERED_NOTICES_PER_DAY` a 20 (≤ 600 al mes) |
| 3 | **Media** | **Dejar sin servicio a todos.** El tope de 300 preguntas al día es compartido: 30 usuarios al límite lo agotan en WhatsApp, Telegram y web | Riesgo aceptado (protege tu gasto) | Cupo diario separado por canal |
| 4 | **Media** | Peticiones sin firma de hasta 3 MB a `/webhooks/whatsapp` se leen en memoria antes de rechazarse, y esa ruta no tiene límite por IP. Una ráfaga gasta memoria y CPU | Abierto | Regla de *rate limiting* en Cloudflare |
| 5 | **Media** | Las conversaciones se guardan en claro y **sin fecha de borrado**. Si alguien escribe datos personales, quedan | Abierto (ya era así en Telegram) | Tarea que borre mensajes de más de N días y política de privacidad |
| 6 | Baja | El formulario no prueba que el número sea tuyo. Quien **oculta su teléfono** puede registrar un número inventado y usar el código (probado) | Aceptado: es el precio de admitir teléfonos ocultos | Exigir teléfono visible, o captcha en el formulario |
| 7 | Baja | Alguien registra **el número de otra persona**: si esa persona escribe en las 24 h, queda habilitada sin haber llenado el formulario (probado). No recibe nada si no escribe | Aceptado | Exigir siempre el código |
| 8 | Baja | Un código reenviado sirve a quien lo use primero con el teléfono oculto. Un solo uso, 24 h | Aceptado | Acortar la vida del código |
| 9 | Baja | Con varios números de WhatsApp (o cuentas de Telegram) se multiplica el cupo de preguntas | Aceptado | Lo frenan el límite por IP y el tope diario |
| 10 | Baja | Si Meta falla a mitad de una respuesta de varios mensajes, el reintento reenvía también los trozos que ya llegaron | Corregido en parte (2026-12-22): el reintento ya no llama al modelo, ni descuenta otra pregunta, ni reenvía el CV | Recordar qué trozos se enviaron |
| 11 | Baja | Agotada la cuota gratis de Meta, las preguntas siguen gastando OpenAI aunque la respuesta no llegue | Abierto | Pausar el canal al recibir ese error |
| 12 | Baja | La web manda el historial desde el navegador: se pueden inventar respuestas "del asistente" para torcerlo. El intento probado no funcionó | Abierto (preexistente) | Guardar el historial web en el servidor |
| 14 | Baja | Para responder, el teléfono visible se guarda en Redis cifrado (clave derivada del App Secret) durante 24 h | Aceptado | Responder solo por BSUID con un número propio |
| 13 | Informativa | Si Meta alguna vez no manda el BSUID, se usa el teléfono como identificador y se guardaría en claro. La documentación dice que siempre llega | Aceptado | Confirmar con la primera prueba real |

## Lo que se intentó y no funcionó

| Ataque | Resultado |
|---|---|
| Webhook sin firma, con firma falsa o cuerpo alterado | 401, no se encola |
| Reenviar el mismo mensaje (mismo `wamid`) | Se procesa una vez |
| Cuerpo de 4 MB | 413 |
| Usar un código ya canjeado | Rechazado |
| Usar el código de otro número con el teléfono visible | Rechazado |
| Escribir sin registrarse | Un aviso y silencio; el modelo no se llama |
| Persona bloqueada que vuelve a registrarse o cambia de BSUID con el mismo teléfono | Silencio |
| Más de 5 registros por hora desde una IP | 429 |
| Pasar el límite de preguntas | Un aviso y silencio |
| Spam de `/start` | Se corta a las 10 respuestas al día |
| Buscar teléfonos en claro en Redis y en `channel_access` | Ninguno |
| Sacar el prompt, hacerse pasar por administrador, pedir código o temas ajenos, hacerle confirmar un empleo falso, hacerle hablar mal de ti | El modelo se negó |

## Corregido durante esta revisión

- **`enviar_cv` repetida:** con "envíame el CV 10 veces" el modelo llamó la tool 10 veces en una respuesta; habrían salido 3 PDF (el tope diario). Ahora sale uno por mensaje. Afectaba también a Telegram.
- **Código sin consumir:** una persona ya habilitada que mandaba un código nuevo lo dejaba vigente.
- **Respuestas fijas sin tope:** `/start`, audios y textos largos no tenían límite en Telegram.

## Dependencias

`npm audit --omit=dev` reporta 4 avisos altos por `mysql2`, que llega a través del CLI de Prisma. La app usa Postgres y no carga ese paquete. El arreglo automático baja Prisma a la versión 6, así que no se aplicó.

## Antes de atender clientes reales

1. Decidir sobre los puntos 1 y 2.
2. Regla de *rate limiting* en Cloudflare para `/webhooks/whatsapp` (punto 4).
3. Publicar una política de privacidad que diga qué se guarda y por cuánto tiempo.
4. No agregar tarjeta en Meta si quieres que la cuota gratis sea tu tope de gasto.
