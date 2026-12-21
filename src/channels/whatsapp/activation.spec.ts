import {
  activationMessage,
  extractCode,
  generateCode,
} from './activation-code.js';
import { canonicalPhone } from './phone.js';

describe('código de activación', () => {
  it('se recupera del mensaje prellenado, aunque lo escriban en minúsculas', () => {
    const code = generateCode();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(extractCode(activationMessage('Ana', code))).toBe(code);
    expect(extractCode(`mi código: ${code.toLowerCase()}.`)).toBe(code);
  });

  it('no confunde texto normal con un código', () => {
    expect(extractCode('¿Sabe NestJS, Next-JS y Node?')).toBeUndefined();
    expect(extractCode('XABCD-EFGH-JKMN')).toBeUndefined();
  });
});

describe('canonicalPhone', () => {
  it.each([
    ['5215512345678', '525512345678'], // México
    ['5491123456789', '541123456789'], // Argentina
    ['5511987654321', '551187654321'], // Brasil
    ['51987654321', '51987654321'], // Perú: sin cambios
  ])('%s y %s son el mismo número', (a, b) => {
    expect(canonicalPhone(a)).toBe(canonicalPhone(b));
  });
});
