import { readFileSync } from 'node:fs';
import { profileSchema } from '../knowledge/profile.schema.js';
import { buildSystemPrompt, cvLinkText, SEND_CV_TOOL } from './prompt.js';

const profile = profileSchema.parse(
  JSON.parse(readFileSync('knowledge/profile.json', 'utf8')),
);
const cvUrl = 'https://cdn.example.com/cv.pdf';

describe('buildSystemPrompt', () => {
  it('web: Markdown y el CV como enlace', () => {
    const prompt = buildSystemPrompt(profile, { cvUrl, channel: 'web' });
    expect(prompt).toMatch(/^Eres el asistente del portafolio web de /);
    expect(prompt).toContain('formulario de contacto');
    expect(prompt).toContain(`[${cvLinkText(profile)}](${cvUrl})`);
    expect(prompt).toContain(`"cv": "${cvUrl}"`);
    expect(prompt).not.toContain(SEND_CV_TOOL);
  });

  it('telegram: el CV va con la tool y su URL no aparece en el prompt', () => {
    const prompt = buildSystemPrompt(profile, { cvUrl, channel: 'telegram' });
    expect(prompt).toContain('en Telegram');
    expect(prompt).toContain(SEND_CV_TOOL);
    expect(prompt).toContain('**negritas**');
    expect(prompt).not.toContain(cvUrl);
    expect(prompt).not.toContain('formulario de contacto');
  });

  it('telegram sin CV_URL: no menciona la tool', () => {
    const prompt = buildSystemPrompt(profile, { channel: 'telegram' });
    expect(prompt).not.toContain(SEND_CV_TOOL);
  });

  it('whatsapp: el CV va con la tool y su URL no aparece en el prompt', () => {
    const prompt = buildSystemPrompt(profile, { cvUrl, channel: 'whatsapp' });
    expect(prompt).toContain('en WhatsApp');
    expect(prompt).toContain(SEND_CV_TOOL);
    expect(prompt).not.toContain(cvUrl);
  });
});
