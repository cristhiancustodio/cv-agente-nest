import { splitMessage } from '../split-message.js';
import { toPlainText, toTelegramHtml } from './telegram-format.js';

describe('toTelegramHtml', () => {
  it('convierte negritas, cursivas, listas y enlaces', () => {
    const md = [
      'Tiene **4 años** de experiencia con *NestJS*.',
      '- Backend',
      '* Frontend',
      'Mira su [Perfil de LinkedIn](https://linkedin.com/in/alguien).',
    ].join('\n');

    expect(toTelegramHtml(md)).toBe(
      [
        'Tiene <b>4 años</b> de experiencia con <i>NestJS</i>.',
        '• Backend',
        '• Frontend',
        'Mira su <a href="https://linkedin.com/in/alguien">Perfil de LinkedIn</a>.',
      ].join('\n'),
    );
  });

  it('escapa & < > para que Telegram no los lea como etiquetas', () => {
    expect(toTelegramHtml('C# & <script>alert(1)</script> 2 > 1')).toBe(
      'C# &amp; &lt;script&gt;alert(1)&lt;/script&gt; 2 &gt; 1',
    );
  });

  it('solo enlaza http(s): un javascript: queda como texto', () => {
    const html = toTelegramHtml('[clic](javascript:alert(1))');
    expect(html).not.toContain('<a');
    expect(html).toBe('[clic](javascript:alert(1))');
  });

  it('mantiene & y _ de las URLs', () => {
    expect(
      toTelegramHtml('[Repo](https://github.com/a/mi_repo_nuevo?x=1&y=2)'),
    ).toBe('<a href="https://github.com/a/mi_repo_nuevo?x=1&amp;y=2">Repo</a>');
  });

  it('convierte los títulos en negritas', () => {
    expect(toTelegramHtml('## Experiencia')).toBe('<b>Experiencia</b>');
  });

  it('no confunde una multiplicación con cursiva', () => {
    expect(toTelegramHtml('2 * 3 = 6')).toBe('2 * 3 = 6');
  });
});

describe('toPlainText', () => {
  it('quita las marcas y deja las URLs visibles', () => {
    expect(toPlainText('**Hola** - [Repo](https://github.com/x)')).toBe(
      'Hola - Repo: https://github.com/x',
    );
  });
});

describe('splitMessage', () => {
  it('no parte un texto corto', () => {
    expect(splitMessage('hola', 10)).toEqual(['hola']);
  });

  it('parte en saltos de línea sin pasar del máximo', () => {
    const chunks = splitMessage('aaaa\nbbbb\ncccc', 9);
    expect(chunks).toEqual(['aaaa\nbbbb', 'cccc']);
    expect(chunks.every((c) => c.length <= 9)).toBe(true);
  });
});
