// Optional password for the whole app (browser login prompt). Turned on by setting APP_PASSWORD.
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s) => createHash('sha256').update(s).digest();

export function passwordGate(user, password) {
  const expected = digest(`${user}:${password}`);
  return (req, res, next) => {
    const [scheme, encoded = ''] = (req.headers.authorization || '').split(' ');
    const given = digest(Buffer.from(encoded, 'base64').toString('utf8'));
    if (scheme.toLowerCase() === 'basic' && timingSafeEqual(given, expected)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Rental Manager", charset="UTF-8"');
    res.status(401).send('Login required');
  };
}
