// Registra el webhook del bot en Telegram y muestra su estado.
//   npm run telegram:set-webhook
//
// Usa TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET y PUBLIC_BASE_URL del .env.
// En local, PUBLIC_BASE_URL es la URL del túnel de Cloudflare, que debe estar
// levantado para que Telegram pueda entregar los mensajes.

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const baseUrl = process.env.PUBLIC_BASE_URL?.replace(/\/$/, '');

if (!token || !secret || !baseUrl) {
  console.error(
    'Faltan variables en .env: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET y PUBLIC_BASE_URL.',
  );
  process.exit(1);
}
if (!baseUrl.startsWith('https://')) {
  console.error(
    `Telegram solo acepta webhooks HTTPS. PUBLIC_BASE_URL es ${baseUrl}`,
  );
  process.exit(1);
}

async function call(method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  });
  const body = (await res.json()) as {
    ok: boolean;
    result?: unknown;
    description?: string;
  };
  if (!body.ok) throw new Error(`${method}: ${body.description}`);
  return body.result;
}

const url = `${baseUrl}/webhooks/telegram`;

await call('setWebhook', {
  url,
  secret_token: secret,
  allowed_updates: ['message'],
  // Los mensajes que llegaron mientras el bot no tenía webhook se descartan.
  drop_pending_updates: true,
  max_connections: 10,
});
await call('setMyCommands', {
  commands: [
    { command: 'start', description: 'Saludo y ejemplos de preguntas' },
  ],
});

const me = (await call('getMe')) as { username: string };
const info = (await call('getWebhookInfo')) as Record<string, unknown>;

console.log(`Webhook registrado para @${me.username}: ${url}`);
console.log({
  url: info.url,
  pending_update_count: info.pending_update_count,
  last_error_date: info.last_error_date
    ? new Date(Number(info.last_error_date) * 1000).toISOString()
    : undefined,
  last_error_message: info.last_error_message,
});
