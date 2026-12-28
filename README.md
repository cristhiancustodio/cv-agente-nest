<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Base de datos

Postgres en Supabase con Prisma 7. El esquema está en `prisma/schema.prisma` y cada cambio queda como una migración SQL en `prisma/migrations/`, que se sube a git.

```bash
# Después de editar el esquema: crea la migración y la aplica en la base de desarrollo
npm run db:migrate -- --name descripcion_del_cambio

# Aplica las migraciones pendientes (producción: paso previo al deploy)
npm run db:deploy

# Qué migraciones faltan por aplicar
npm run db:status
```

- Las migraciones usan `DIRECT_URL` (Session pooler); la app usa `DATABASE_URL` (Transaction pooler).
- Las tablas nacen cerradas para la Data API de Supabase: RLS activo y sin permisos para `anon`/`authenticated` (migración `lock_public_schema`). La app se conecta como dueña de las tablas y no la afecta.
- Los tests e2e nunca tocan la base de datos real: reemplazan `PrismaService` por un doble.
- `GET /health` comprueba que el proceso está vivo; `GET /ready`, que llega a la base de datos y a Redis (healthcheck del deploy). Si algo falla responden 503 solo con el estado (`up`/`down`); el detalle del error queda en los logs.

## Chat (`POST /chat`)

El agente responde preguntas sobre el perfil de `knowledge/profile.json` con OpenAI, en streaming con el formato de `useChat` del AI SDK.

Probarlo desde Postman:

- `POST http://localhost:<PORT>/chat`
- Cabeceras: `Content-Type: application/json` y `x-internal-secret: <INTERNAL_API_SECRET del .env>`
- Body:

```json
{
  "messages": [
    { "role": "user", "parts": [{ "type": "text", "text": "¿Qué experiencia tiene con NestJS?" }] }
  ]
}
```

Para una conversación, se manda el historial completo (como hace la web), con las respuestas anteriores como `"role": "assistant"`.

| Respuesta | Cuándo |
|---|---|
| 200 (stream) | Responde; en `data: {"type":"text-delta",...}` viene el texto por partes |
| 400 | Body inválido, el último mensaje no es del usuario, pregunta de más de 400 caracteres |
| 401 | Falta `x-internal-secret` o no coincide |
| 429 | Pasó un límite: por visitante, por conversación o diario (por defecto 10 en 24 h, 10 y 300; se cambian con `CHAT_LIMIT_*` en `.env`) |
| 503 | Redis no está disponible (sin límites no se responde) |

**Qué se guarda:** de la web, solo una fila por pregunta en `usage_events` (canal, hash HMAC de la IP, estado, modelo y tokens). La conversación no se guarda: vive en el navegador. La IP real no se guarda en ningún lado, ni en Redis.

## Telegram (`POST /webhooks/telegram`)

El mismo agente responde en un bot de Telegram, recuerda la conversación y envía el CV en PDF como archivo.

```
Telegram ─► POST /webhooks/telegram ─► guard del secreto ─► cola "incoming-messages" ─► 200
                                                                   │
Worker: límites ─► historial (Postgres) ─► agente + tool enviar_cv ─► sendMessage / sendDocument
```

- **Webhook:** valida la cabecera `X-Telegram-Bot-Api-Secret-Token`, encola y responde 200 enseguida. El `jobId` es `telegram-<update_id>`, así un reintento de Telegram no se procesa dos veces. Solo se responden chats privados; los grupos se ignoran.
- **Formato:** el modelo escribe el mismo Markdown reducido que en la web y `telegram-format.ts` lo convierte al HTML de Telegram (HTML y no MarkdownV2, que obliga a escapar 18 caracteres). Si Telegram rechaza el HTML, se reenvía sin formato.
- **CV:** la tool `enviar_cv` manda el PDF de `CV_URL` con `sendDocument` (Telegram lo descarga de esa URL). Máximo `CV_SEND_LIMIT_PER_DAY` envíos por usuario al día (3 por defecto).
- **Memoria:** `conversations` y `messages` guardan las preguntas y respuestas; al modelo van las últimas 6 de las 24 h anteriores.
- **Límites:** los mismos de la web (`CHAT_LIMIT_*`). Al llegar al tope se avisa una sola vez y después se ignora en silencio.
- **Respuestas fijas** (sin modelo ni cupo): `/start`, mensajes que no son texto y preguntas de más de 400 caracteres.

### Probarlo en local

Telegram solo manda webhooks a una URL HTTPS pública. En local se usa un túnel de Cloudflare (`cv.custoxdevelop.online` → `localhost:3002`, configurado en `~/.cloudflared/cv-agente.yml`, que solo publica `/webhooks/*` y `/health`).

1. Crea el bot con [@BotFather](https://t.me/BotFather) (`/newbot`) y completa en `.env`: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`) y `PUBLIC_BASE_URL=https://cv.custoxdevelop.online`.
2. Levanta la app y el túnel, cada uno en su terminal (Redis arranca solo con Docker; si lo paraste, `sudo docker compose up -d`):

   ```bash
   npm run start:dev
   npm run tunel   # cloudflared tunnel --config ~/.cloudflared/cv-agente.yml run cv-agente
   ```

3. Registra el webhook (una vez, o cuando cambie la URL o el secreto): `npm run telegram:set-webhook`. Debe mostrar `last_error_message: undefined`.
4. Escríbele al bot.

Si `last_error_message` dice 403, Cloudflare está bloqueando a Telegram: excluye `/webhooks/telegram` de Bot Fight Mode o del WAF.

`RUN_WORKER=false` deja el proceso solo recibiendo webhooks (para correr el worker en otro servicio); los tests e2e lo usan así.

## WhatsApp (`POST /webhooks/whatsapp`)

El mismo agente en WhatsApp (Cloud API de Meta), con memoria, límites y el CV en PDF. **La persona escribe primero** (no se pagan conversaciones iniciadas ni hacen falta plantillas) y solo se responde a quien pasó por el formulario.

```
Formulario ─► POST /whatsapp/activations ─► enlace wa.me con un código ─► la persona pulsa enviar
Meta ─► POST /webhooks/whatsapp ─► firma ─► cola ─► 200
Worker: ¿habilitada? ─► límites ─► historial ─► agente + tool enviar_cv ─► Cloud API
```

### Contrato del formulario (para `cv2`)

Lo llama el **servidor** de la web, nunca el navegador (lleva el secreto):

```http
POST /whatsapp/activations
x-internal-secret: <INTERNAL_API_SECRET>
x-client-ip: <IP del visitante>
content-type: application/json

{ "phone": "+51 987 654 321" }
```

| Respuesta | Qué significa |
|---|---|
| `200 { "url": "https://wa.me/...", "expiresAt": "..." }` | Abre `url`: aparece el chat con el mensaje escrito |
| `400` | Teléfono sin código de país o mal escrito |
| `401` | Secreto incorrecto |
| `429` | Más de 5 registros en una hora desde esa IP |
| `503` | WhatsApp apagado o Redis caído |

### Cómo se habilita una persona

El mensaje prellenado lleva un código de un solo uso (24 h). Se canjea así: con el teléfono visible debe ser el del formulario; con el teléfono oculto (usuarios con nombre de usuario) basta el código. Si borra el código pero su teléfono visible coincide, también queda habilitada. Se guarda en `channel_access` el identificador de Meta (BSUID) y el HMAC del teléfono, nunca el número.

Bloquear a alguien (en Supabase): `update channel_access set revoked_at = now() where ...`. Volver a llenar el formulario no lo desbloquea.

### Límites

10 preguntas por persona cada 24 h y 300 al día en total (`CHAT_LIMIT_*`), 3 envíos del CV al día, 10 respuestas fijas por persona al día, y para quien no está habilitado un aviso cada 24 h (50 al día entre todos).

Meta da **1.000 respuestas gratis al mes** por número. Sin método de pago en la cuenta, al agotarlas deja de entregarlas en vez de cobrar.

### Probarlo en local

1. Completa las variables `WHATSAPP_*` del `.env` (ver `.env.example`).
2. `npm run db:deploy` (crea `channel_access`), `npm run start:dev` y `npm run tunel`.
3. En Meta: *WhatsApp → Configuration → Webhook*, URL `https://cv.custoxdevelop.online/webhooks/whatsapp`, tu `WHATSAPP_VERIFY_TOKEN`, y suscríbete al campo `messages`.
4. `npm run whatsapp:setup` (suscribe la app a tu WABA y muestra el estado del número).
5. Pide el enlace con Postman, ábrelo y envía el mensaje.

Si Meta recibe 403, excluye `/webhooks/whatsapp` de Bot Fight Mode o del WAF. El análisis de riesgos está en [docs/seguridad-whatsapp.md](docs/seguridad-whatsapp.md).

## Redis local

`docker-compose.yml` levanta Redis con contraseña (`REDIS_PASSWORD` del `.env`), accesible solo desde `127.0.0.1`, con persistencia y `noeviction` (lo exige BullMQ).

```bash
sudo docker compose up -d     # levantar
sudo docker compose ps        # debe decir "healthy"
sudo docker compose down      # parar (los datos quedan en el volumen)
```

Si Redis no está, la app arranca igual: avisa una vez en el log y `/ready` responde 503 hasta que vuelva.

## Correr en tu PC con Docker (modo producción)

`docker-compose.yml` levanta la app, Redis y el túnel `cv-agente`, y los vuelve a levantar al encender la PC.

```bash
sudo docker compose up -d --build    # levantar, o actualizar tras cambiar código o .env
sudo docker compose ps               # estado
sudo docker compose logs -f app      # logs
sudo docker compose down             # apagar
```

No ejecutes a la vez `npm run tunel`: el tráfico se repartiría entre los dos conectores. Los valores de producción que pisan al `.env` (límites de preguntas, CORS...) están en `docker-compose.yml`.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
