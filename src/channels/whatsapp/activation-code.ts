import { randomInt } from 'node:crypto';

/** Sin 0/O, 1/I/L: se pueden leer sin confundirse. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const BLOCK = `[${ALPHABET}]{4}`;
const CODE_PATTERN = new RegExp(
  `(?<![A-Z0-9])${BLOCK}-${BLOCK}-${BLOCK}(?![A-Z0-9])`,
  'i',
);

/** 12 caracteres aleatorios (~59 bits): no se puede adivinar probando. */
export function generateCode(): string {
  const block = () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(
      '',
    );
  return `${block()}-${block()}-${block()}`;
}

export function extractCode(text: string): string | undefined {
  return CODE_PATTERN.exec(text)?.[0].toUpperCase();
}

/** El texto que la persona encuentra ya escrito al abrir el chat. */
export function activationMessage(shortName: string, code: string): string {
  return `Hola, quiero conversar con el asistente de ${shortName}. Mi código es ${code}`;
}
