import { ServiceUnavailableException } from '@nestjs/common';

type Section = Record<string, { status?: unknown }> | undefined;

/**
 * Si un chequeo falla, Terminus pone el mensaje del error en la respuesta
 * (`Stream isn't writeable...`, un host de la base de datos...). Los health
 * checks son públicos: la respuesta deja solo el estado de cada dependencia, y
 * el detalle queda en el log que Terminus escribe al fallar.
 */
export async function withoutErrorDetails<T>(check: Promise<T>): Promise<T> {
  try {
    return await check;
  } catch (error) {
    if (error instanceof ServiceUnavailableException) {
      throw new ServiceUnavailableException(stripDetails(error.getResponse()));
    }
    throw error;
  }
}

function stripDetails(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return body;
  const { info, error, details, ...rest } = body as Record<string, Section>;
  return {
    ...rest,
    ...(info && { info: statusOnly(info) }),
    ...(error && { error: statusOnly(error) }),
    ...(details && { details: statusOnly(details) }),
  };
}

function statusOnly(section: NonNullable<Section>) {
  return Object.fromEntries(
    Object.entries(section).map(([key, value]) => [
      key,
      { status: value?.status },
    ]),
  );
}
