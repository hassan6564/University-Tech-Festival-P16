import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';

// Pre-hashing lets the application accept passwords of any non-empty length
// without bcrypt's 72-byte input limit silently truncating them.
const digest = password => createHash('sha256').update(password, 'utf8').digest('hex');
export const hashPassword = password => bcrypt.hash(digest(password), 12);
export async function comparePassword(password, passwordHash) {
  if (typeof password !== 'string' || !passwordHash) return false;
  if (await bcrypt.compare(digest(password), passwordHash)) return true;
  // Backward compatibility for databases seeded before pre-hashing was added.
  return Buffer.byteLength(password) <= 72 && bcrypt.compare(password, passwordHash);
}
