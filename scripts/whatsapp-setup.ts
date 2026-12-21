// Suscribe la app a tu cuenta de WhatsApp Business y muestra el estado del número.
//   npm run whatsapp:setup
//   npm run whatsapp:setup -- --register 123456   # además registra el número
//
// La URL del webhook se configura a mano en Meta (WhatsApp → Configuration).

const token = process.env.WHATSAPP_TOKEN;
const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const accountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
const version = process.env.WHATSAPP_API_VERSION || 'v27.0';

if (!token || !phoneNumberId || !accountId) {
  console.error(
    'Faltan variables en .env: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID y WHATSAPP_BUSINESS_ACCOUNT_ID.',
  );
  process.exit(1);
}

async function call(path: string, body?: Record<string, unknown>) {
  const res = await fetch(`https://graph.facebook.com/${version}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const result = (await res.json()) as { error?: { message?: string } };
  if (!res.ok) throw new Error(`${path}: ${result.error?.message}`);
  return result;
}

const flag = process.argv.indexOf('--register');
if (flag !== -1) {
  const pin = process.argv[flag + 1];
  if (!/^\d{6}$/.test(pin ?? '')) {
    console.error('El PIN son 6 dígitos: --register 123456');
    process.exit(1);
  }
  await call(`${phoneNumberId}/register`, {
    messaging_product: 'whatsapp',
    pin,
  });
  console.log('Número registrado en la Cloud API.');
}

await call(`${accountId}/subscribed_apps`, {});
console.log('App suscrita a la cuenta de WhatsApp Business.');

console.log(
  await call(
    `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
  ),
);
