// Usage: npm run create-admin -- "Name" email@domain.iq 'a-long-password'
import { migrate } from "../db/migrate.js";
import { one, pool } from "../db/pool.js";
import { hashPassword } from "../lib/crypto.js";

const [name, email, password] = process.argv.slice(2);
if (!name || !email || !password || password.length < 10) {
  console.error('Usage: npm run create-admin -- "Full Name" email@domain password(min 10 chars)');
  process.exit(1);
}
await migrate(false);
const role = await one("SELECT id FROM admin_roles WHERE key='super_admin'");
const a = await one(`INSERT INTO admins(name, email, password_hash, role_id) VALUES ($1, lower($2), $3, $4)
                     ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash, is_active=true RETURNING id, email`,
  [name, email, await hashPassword(password), role.id]);
console.log(`Super admin ready: ${a.email}`);
await pool.end();
