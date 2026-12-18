import { buildSsl, withoutSslParams } from './prisma.service.js';

describe('conexión a la base de datos', () => {
  it('quita los parámetros ssl* de la URL y conserva los demás', () => {
    const url = withoutSslParams(
      'postgresql://u:p@host:6543/postgres?sslmode=disable&pgbouncer=true&sslcert=x',
    );
    expect(url).toBe('postgresql://u:p@host:6543/postgres?pgbouncer=true');
  });

  it('sin certificado cifra pero no verifica; con certificado verifica', () => {
    expect(buildSsl(undefined)).toEqual({ rejectUnauthorized: false });
    const ssl = buildSsl('package.json');
    expect(ssl.rejectUnauthorized).toBe(true);
    expect(ssl.ca).toEqual(expect.any(String));
  });
});
