import { toWhatsappText } from './whatsapp-format.js';

describe('toWhatsappText', () => {
  it('convierte negritas, cursivas, listas y enlaces', () => {
    const md = [
      '## Experiencia',
      'Tiene **4 años** con *NestJS*.',
      '* Backend',
      '- Frontend',
      '[Perfil de LinkedIn](https://linkedin.com/in/alguien)',
      '[https://a.com](https://a.com)',
    ].join('\n');

    expect(toWhatsappText(md)).toBe(
      [
        '*Experiencia*',
        'Tiene *4 años* con _NestJS_.',
        '- Backend',
        '- Frontend',
        'Perfil de LinkedIn: https://linkedin.com/in/alguien',
        'https://a.com',
      ].join('\n'),
    );
  });

  it('no confunde una multiplicación con cursiva ni toca los _ de una URL', () => {
    expect(toWhatsappText('2 * 3 = 6 en mi_repo_nuevo')).toBe(
      '2 * 3 = 6 en mi_repo_nuevo',
    );
  });
});
