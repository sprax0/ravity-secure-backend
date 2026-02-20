import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { pool } from './db.js';

dotenv.config();

const username = process.argv[2];
const password = process.argv[3];
const role = process.argv[4] || 'special';

if (!username || !password) {
  process.stderr.write('Usage: node src/create_user.js <username> <password> [operator|special|admin]\n');
  process.exit(1);
}

if (!['operator', 'special', 'admin'].includes(role)) {
  process.stderr.write('Invalid role\n');
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);
await pool.query(
  `INSERT INTO users (username, password_hash, role)
   VALUES ($1, $2, $3)
   ON CONFLICT (username)
   DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
  [username, hash, role]
);
await pool.end();
process.stdout.write('User upsert completed.\n');
