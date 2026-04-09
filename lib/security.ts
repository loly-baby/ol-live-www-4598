import crypto from 'node:crypto';
export function sha256(input: string) { return crypto.createHash('sha256').update(input).digest('hex'); }
export function randomToken(bytes=32) { return crypto.randomBytes(bytes).toString('hex'); }
export function hashPassword(password: string) { const salt = crypto.randomBytes(16).toString('hex'); const derived = crypto.scryptSync(password, salt, 64).toString('hex'); return `${salt}:${derived}`; }
export function verifyPassword(password: string, stored: string) { const [salt, expected] = stored.split(':'); if (!salt || !expected) return false; const actual = crypto.scryptSync(password, salt, 64).toString('hex'); const a=Buffer.from(actual,'hex'); const b=Buffer.from(expected,'hex'); return a.length===b.length && crypto.timingSafeEqual(a,b); }
