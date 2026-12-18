import { z } from 'zod';

/**
 * Las partes de knowledge/profile.json que usa el agente (el mismo formato que
 * cv2/data/content.json). Se valida al arrancar: un perfil mal editado detiene
 * la app con el campo exacto, en vez de dar respuestas raras.
 */
export const profileSchema = z.object({
  meta: z.object({
    name: z.string().min(1),
    shortName: z.string().min(1),
    role: z.string(),
    email: z.string(),
    phone: z.string(),
    location: z.string(),
    linkedin: z.string(),
    github: z.string(),
  }),
  about: z.object({ paragraphs: z.array(z.string()) }),
  experience: z.object({
    items: z.array(
      z.object({
        company: z.string(),
        companyNote: z.string(),
        role: z.string(),
        location: z.string(),
        startDate: z.string(),
        endDate: z.string(),
        current: z.boolean(),
        bullets: z.array(z.string()),
        tech: z.array(z.string()),
      }),
    ),
  }),
  education: z.object({
    items: z.array(
      z.object({
        institution: z.string(),
        title: z.string(),
        location: z.string(),
        period: z.string(),
        honors: z.string(),
      }),
    ),
    certifications: z.array(
      z.object({ name: z.string(), issuer: z.string(), date: z.string() }),
    ),
  }),
  skills: z.object({
    categories: z.array(
      z.object({
        name: z.string(),
        items: z.array(z.object({ name: z.string() })),
      }),
    ),
  }),
  projects: z.object({
    items: z.array(
      z.object({
        title: z.string(),
        description: z.string(),
        tech: z.array(z.string()),
        links: z.object({
          demo: z.string().optional(),
          repo: z.string().optional(),
        }),
      }),
    ),
  }),
});

export type Profile = z.infer<typeof profileSchema>;
