import { createObserveModule } from '@nestjs/observe';

// Una sola llamada, compartida por AppModule y main.ts.
export const { ObserveModule, ObserveInstrument } = createObserveModule();

/** OBSERVE_ENABLED manda si es true o false; si no, solo en producción. */
export function isObserveEnabled(
  flag: string | undefined,
  nodeEnv: string,
): boolean {
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return nodeEnv === 'production';
}
