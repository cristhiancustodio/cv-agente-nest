/**
 * El mismo número puede escribirse distinto en el formulario y en el `from` de
 * WhatsApp (México, Argentina y Brasil): se lleva a una sola forma antes de
 * calcular su hash. Recibe solo dígitos, con código de país.
 */
export function canonicalPhone(digits: string): string {
  if (/^521\d{10}$/.test(digits)) return `52${digits.slice(3)}`;
  if (/^549\d{10}$/.test(digits)) return `54${digits.slice(3)}`;
  if (/^55\d{2}9\d{8}$/.test(digits)) {
    return `${digits.slice(0, 4)}${digits.slice(5)}`;
  }
  return digits;
}

/** Clave con la que se hashea un teléfono (UsageService.hashUser). */
export function phoneKey(digits: string): string {
  return `phone:${canonicalPhone(digits)}`;
}
