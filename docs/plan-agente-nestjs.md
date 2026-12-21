# Plan: agente multicanal con NestJS

Agente de IA que responde preguntas sobre mi perfil profesional, con la **misma lógica** en:

- Web (el chat actual del portafolio)
- Telegram
- WhatsApp
- Instagram (más adelante)

Además puede **enviar mi CV en PDF** por WhatsApp y Telegram, y dar un enlace de descarga en la web.

---

## 1. Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Framework | NestJS 12 (ESM) + TypeScript, Vitest, oxlint | Mostrar arquitectura modular, inyección de dependencias, guards, colas |
| Conocimiento | **JSON en el prompt**, como hoy (sin RAG por ahora) | El perfil pesa ~13 KB (~3–4k tokens): verlo completo da mejores respuestas que trocearlo. OpenAI cachea prompts > 1024 tokens, así que es barato |
| Capacidades extra | **Tools** (function calling) | Acciones que no son texto (enviar CV) y una puerta para crecer sin tocar el núcleo |
| LLM | OpenAI con el AI SDK (`ai` + `@ai-sdk/openai`), `gpt-4.1-mini` | Es lo que ya funciona en la web; el AI SDK corre igual en Node/Nest |
| Base de datos | Postgres (Supabase) con Prisma 7 (adaptador `pg`) | Historial de conversaciones por canal y métricas de uso |
| Cola + límites | Redis + BullMQ | Los webhooks deben responder 200 rápido; los límites dejan de vivir en memoria |
| Repo | Aparte: `cv-agente-nest` (hermano de `cv2`) | Proyecto independiente para mostrar en GitHub |
| Hosting | Railway (API + Redis), Supabase (Postgres + Storage) | Siempre encendido, deploy desde GitHub, bajo costo |

**Fuera de alcance por ahora:** RAG / embeddings, Instagram, panel de administración visual.

---

## 2. Arquitectura

Monolito modular con **adaptadores por canal**. El agente no sabe de qué canal viene el mensaje: cada canal convierte lo que recibe a un formato común y sabe cómo responder en el suyo.

```
Web (Next.js) ──► POST /chat (stream) ─────────────┐
                                                    │
Telegram ──► POST /webhooks/telegram ─┐             │
                                      ├─► Cola ─► Worker ─┤
WhatsApp ──► POST /webhooks/whatsapp ─┘  (BullMQ)         │
                                                          ▼
                                              AgentService
                                    (prompt + perfil JSON + historial + tools)
                                                          │
                                                          ▼
                                    ChannelAdapter.sendText / sendDocument
```

- **Web:** responde en streaming de forma directa (sin cola), porque el usuario espera la respuesta en la misma petición.
- **Telegram y WhatsApp:** el controlador valida la firma, deduplica, encola y devuelve `200` al instante. El worker procesa y responde con la API de cada plataforma.

### Contratos comunes (`channels/channel.types.ts`)

```ts
export type Channel = 'web' | 'telegram' | 'whatsapp' | 'instagram';

export interface IncomingMessage {
  channel: Channel;
  externalUserId: string;   // IP/sessionId en web, chat_id en Telegram, teléfono en WhatsApp
  externalMessageId: string; // para deduplicar reintentos
  text: string;
  receivedAt: Date;
}

export interface ChannelAdapter {
  readonly channel: Channel;
  sendText(userId: string, text: string): Promise<void>;
  sendDocument(userId: string, doc: { url: string; filename: string; caption?: string }): Promise<void>;
}
```

### Estructura de carpetas

```
cv-agente-nest/
  knowledge/
    profile.json            # copia de cv2/data/content.json (fuente del conocimiento)
  prisma/
    schema.prisma
  src/
    main.ts
    app.module.ts
    config/                 # ConfigModule + validación de env con zod
    knowledge/              # KnowledgeService: carga y expone el perfil JSON
    agent/
      agent.service.ts      # orquesta prompt + historial + LLM + tools
      prompt.ts             # mismas reglas que lib/ai/prompt.ts de la web
      tools/
        enviar-cv.tool.ts
        index.ts            # registro de tools
    conversations/          # historial por (canal, usuario) en Postgres
    channels/
      channel.types.ts
      web/                  # WebController: POST /chat con stream
      telegram/             # TelegramController (webhook) + TelegramAdapter
      whatsapp/             # WhatsappController (verify + webhook) + WhatsappAdapter
    queue/                  # procesador "incoming-messages"
    limits/                 # RateLimitService en Redis
    admin/                  # endpoints protegidos (recargar perfil, ver uso)
    common/                 # guards (ApiKey, firmas), filtros, logging
  test/                     # e2e de webhooks y del chat
  Dockerfile
```

---

## 3. Conocimiento (JSON)

- **Fuente:** `knowledge/profile.json`, con el mismo formato que `cv2/data/content.json`.
- **KnowledgeService:** lo carga al arrancar y arma el bloque `<informacion>` con la misma función que hoy está en `lib/ai/prompt.ts` (`buildKnowledge`). Solo se envían los datos útiles, no los textos de la interfaz.
- **Cómo lo actualizo:**
  1. Edito `knowledge/profile.json` y hago push a `main`.
  2. Railway redespliega solo y el nuevo perfil queda activo.
  3. (Opcional) `POST /admin/reload-profile` para recargarlo sin redeploy.
- **Evitar la duplicación (fase final):** la web deja de leer su `content.json` local y consume `GET /profile` de la API. Así hay una sola fuente de verdad.

---

## 4. Tools

Las tools se registran en `agent/tools/` y reciben un **contexto** con el canal y el usuario, así cada tool sabe cómo actuar según dónde está.

```ts
interface ToolContext {
  channel: Channel;
  userId: string;
  adapter: ChannelAdapter;
}
```

| Tool | Qué hace | Fase |
|---|---|---|
| `enviar_cv` | WhatsApp/Telegram: envía el PDF como documento. Web: devuelve un enlace firmado de descarga | F4 |
| `avisar_contacto` (opcional) | Si alguien quiere contactarme (reclutador, cliente), me notifica por Telegram o correo con su mensaje | F6 |

Reglas para agregar una tool nueva:
- Una sola responsabilidad y una descripción clara (el modelo decide usarla por la descripción).
- Validar sus parámetros con zod.
- Tope de pasos por respuesta (`stopWhen: stepCountIs(3)`) para que no entre en bucles.
- Límite propio si es costosa (por ejemplo, `enviar_cv` como máximo 3 veces al día por usuario).

**CV:** el PDF vive en un bucket privado de Supabase Storage (`cv/cv.pdf`). Cada envío usa una URL firmada de corta duración. Telegram (`sendDocument`) y WhatsApp (mensaje `document` con `link`) descargan el archivo desde esa URL.

---

## 5. Canales

### Web
- `POST /chat` en Nest con la misma validación de hoy (zod, solo `user`/`assistant`, largo máximo, historial recortado).
- Respuesta en streaming con `pipeUIMessageStreamToResponse` del AI SDK: el `useChat` del front no cambia.
- `app/api/chat/route.ts` de Next queda como **proxy delgado** hacia Nest:
  - Mantiene el chequeo de origen.
  - Envía la cabecera `x-internal-secret` (`INTERNAL_API_SECRET`) y la IP real del visitante.
  - La URL y el secreto de la API nunca llegan al navegador.

### Telegram
- Registrar el webhook: `setWebhook` con `url=https://api.../webhooks/telegram` y `secret_token`.
- Guard que valida la cabecera `X-Telegram-Bot-Api-Secret-Token`.
- Deduplicar por `update_id`.
- Responder con `sendMessage` (y `sendChatAction: typing` mientras piensa); el CV con `sendDocument`.
- Comando `/start` con un saludo y ejemplos de preguntas.

### WhatsApp (Cloud API de Meta)
- `GET /webhooks/whatsapp`: verificación con `hub.verify_token` → devuelve `hub.challenge`.
- `POST /webhooks/whatsapp`: guard que valida `X-Hub-Signature-256` (HMAC SHA-256 del body crudo con el App Secret). Hay que habilitar `rawBody` en `main.ts`.
- Deduplicar por `messages[].id` (Meta reintenta si no recibe 200 rápido).
- Ignorar los eventos de estado (`statuses`) y los mensajes que no son texto (responder "por ahora solo leo texto").
- Responder con `POST /{phone-number-id}/messages`: tipo `text` o `document`.
- Como el usuario escribe primero, se responde dentro de la ventana de 24 h con mensajes libres (no se necesitan plantillas).

### Instagram (futuro)
- Nuevo adaptador `channels/instagram/` con la API de mensajería de Instagram (cuenta Business y App Review de Meta).
- El núcleo no cambia: solo se implementa `ChannelAdapter`.

---

## 6. Datos (Prisma)

```prisma
model Conversation {
  id             String    @id @default(cuid())
  channel        String
  externalUserId String
  createdAt      DateTime  @default(now())
  lastMessageAt  DateTime  @default(now())
  messages       Message[]
  @@unique([channel, externalUserId])
}

model Message {
  id                String       @id @default(cuid())
  conversationId    String
  conversation      Conversation @relation(fields: [conversationId], references: [id])
  role              String       // user | assistant | tool
  content           String
  externalMessageId String?      @unique // deduplicación
  tokensIn          Int?
  tokensOut         Int?
  createdAt         DateTime     @default(now())
  @@index([conversationId, createdAt])
}
```

- Al modelo se envían solo los últimos `historyMessages` (6, igual que hoy).
- En Telegram/WhatsApp la conversación "se reinicia" tras 24 h sin mensajes (se toma solo el historial reciente).
- Los tokens guardados sirven para ver el gasto por canal.

---

## 7. Límites y seguridad

**Límites** (se mueven de `lib/ai/limits.ts` a `RateLimitService` en Redis, con los mismos valores):

| Límite | Valor |
|---|---|
| Caracteres por pregunta | 400 |
| Preguntas por usuario de cada canal cada 24 h | 10 |
| Tope global diario (todos los canales) | 300 |
| Tokens máximos por respuesta | 350 |
| Envíos de CV por usuario al día | 3 |

Cuando se alcanza un límite en Telegram/WhatsApp se responde **una sola vez** con el aviso, y luego se ignora en silencio para no gastar mensajes.

**Seguridad:**
- Firmas de webhook verificadas (sección 5) antes de encolar nada.
- `POST /chat` solo acepta peticiones con `x-internal-secret` válido (el proxy de Next).
- `/admin/*` protegido con `ApiKeyGuard` (`ADMIN_API_KEY`).
- Mismas reglas anti-inyección del prompt actual: solo habla del perfil, no revela instrucciones, no cambia de rol.
- Validación de variables de entorno al arrancar: si falta una, la app no levanta.
- Helmet, CORS cerrado, logs sin datos sensibles (los teléfonos se enmascaran).
- Límite de gasto mensual configurado en el panel de OpenAI.

---

## 8. Variables de entorno

```env
# General
NODE_ENV=production
PORT=3000
PUBLIC_BASE_URL=https://api.tu-dominio.com

# IA
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4.1-mini

# Datos
DATABASE_URL=            # Postgres de Supabase (pooler)
DIRECT_URL=              # conexión directa para migraciones de Prisma
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
CV_STORAGE_PATH=cv/cv.pdf
REDIS_URL=

# Seguridad interna
INTERNAL_API_SECRET=     # compartido con la web (Next)
ADMIN_API_KEY=

# Telegram
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=

# WhatsApp
WHATSAPP_TOKEN=          # token permanente de usuario del sistema
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_APP_SECRET=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_API_VERSION=    # versión vigente de la Graph API
```

En la web (`cv2`) se agregan: `AGENT_API_URL` e `INTERNAL_API_SECRET`.

---

## 9. Fases

### F0 · Base
- [x] Crear repo `cv-agente-nest` con Nest CLI.
- [x] Instalar dependencias base (config, zod, ai, Prisma, BullMQ, ioredis, Supabase, helmet).
- [x] `.env.example` con todas las variables.
- [x] ConfigModule + validación de env con zod.
- [x] Prisma + migración inicial contra Supabase.
- [x] Conexión a Redis (local con docker-compose; producción en Railway).
- [x] `GET /health` (proceso) y `GET /ready` (DB y Redis).
- [ ] Dockerfile, GitHub Actions (lint con oxlint + test con Vitest + build).
- [ ] Deploy en Railway con dominio propio.

**Listo cuando:** `/health` responde OK en producción.

### F1 · Núcleo + web
- [x] KnowledgeService con `knowledge/profile.json`.
- [x] Portar el prompt y `buildKnowledge` desde `lib/ai/prompt.ts`.
- [x] AgentService (sin tools todavía). ConversationsService pasa a F2: la web no guarda la conversación (solo `usage_events` con el hash de la IP).
- [x] RateLimitService en Redis con los límites actuales.
- [x] `POST /chat` con streaming y guard de `x-internal-secret`.
- [ ] En `cv2`: convertir `app/api/chat/route.ts` en proxy hacia Nest.
- [x] Tests con Vitest (con el LLM simulado).

**Listo cuando:** el chat de la web funciona igual que hoy, pero pasando por Nest.

### F2 · Telegram
- [x] Módulo de cola (BullMQ) + worker `incoming-messages`.
- [x] TelegramController + guard del secret token + deduplicación.
- [x] TelegramAdapter (`sendMessage`, `sendChatAction`, `sendDocument`).
- [x] Comando `/start`.
- [x] Script `npm run telegram:set-webhook`.
- [x] Historial de la conversación (ConversationsService, 24 h).
- [x] Tool `enviar_cv` adelantada de F4 solo para Telegram: el PDF sale de `CV_URL` (CloudFront), sin Supabase Storage.
- [x] Formato: el modelo escribe Markdown reducido y se convierte al HTML de Telegram.
- [x] En local, webhook por túnel de Cloudflare (`cv.custoxdevelop.online` → `localhost:3002`).

**Listo cuando:** le escribo al bot y responde igual que la web, recordando el contexto.

### F3 · WhatsApp
- [x] Verificación `GET` del webhook.
- [x] Guard de `X-Hub-Signature-256` con `rawBody`.
- [x] Parseo del payload, ignorar `statuses` y mensajes no texto.
- [x] WhatsappAdapter (`text`, `document`).
- [x] Marcar como leído al procesar.
- [x] Habilitación previa: formulario (`POST /whatsapp/activations`) y código de un solo uso; la persona escribe primero.
- [ ] Prueba real con las credenciales de Meta.
- [ ] Formulario en `cv2`.

**Listo cuando:** pregunto por WhatsApp y responde igual que la web.

### F4 · Tool `enviar_cv`
- [ ] Subir el PDF a Supabase Storage (bucket privado). *Por ahora no hace falta: se usa `CV_URL` pública.*
- [x] Registro de tools con `ToolContext` (`src/agent/tools/`).
- [x] `enviar_cv` por canal: documento en Telegram y WhatsApp; la web sigue con el enlace en el prompt.
- [x] Límite de envíos por usuario (`CV_SEND_LIMIT_PER_DAY`).
- [x] Ajustar el prompt: cuándo ofrecer el CV (por canal).

**Listo cuando:** "¿me puedes enviar su CV?" entrega el PDF en cada canal.

### F5 · Pulido para mostrar
- [ ] Tests e2e de los webhooks (con payloads reales de ejemplo y firmas).
- [ ] Logs estructurados con id de petición (pino o `@nestjs/observe`, que ya viene instalado).
- [ ] `GET /admin/usage`: preguntas y tokens por canal y por día.
- [ ] Swagger en `/docs` (solo para el endpoint de admin y `/chat`).
- [ ] README con diagrama de arquitectura y decisiones.

**Listo cuando:** lo puedo explicar y mostrar en una entrevista.

### F6 · Extras
- [ ] Tool `avisar_contacto` (opcional).
- [ ] La web consume `GET /profile` y se elimina `cv2/data/content.json` duplicado.
- [ ] Adaptador de Instagram, cuando se pueda.
- [ ] RAG solo si escribo contenido largo (casos de estudio de proyectos).

---

## 10. Despliegue

| Pieza | Dónde | Nota |
|---|---|---|
| API Nest (HTTP + worker) | Railway | Un solo servicio al inicio; separar el worker si crece el tráfico |
| Redis | Railway | Mismo proyecto que la API |
| Postgres + Storage del CV | Supabase | El plan gratis pausa proyectos tras ~1 semana sin actividad: un ping programado lo evita |
| Web | Vercel (como hoy) | Solo cambia la ruta del chat a proxy |

**Por qué no Vercel/serverless para Nest:** los webhooks y el worker de la cola necesitan un proceso siempre encendido; con arranques en frío Meta y Telegram reintentan y se duplican respuestas. Por la misma razón se evitan los planes gratis que "duermen" el servidor.

**Alternativa para mostrar AWS:** contenedor en Lightsail o EC2 pequeño con Docker + Caddy (HTTPS automático). Más trabajo de infraestructura, pero suma en el CV.

Verificar los precios vigentes de cada servicio antes de contratar.
