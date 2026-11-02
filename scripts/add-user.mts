/**
 * Invites someone to the hub (Supabase projects only).
 *   npm run add-user -- riley@cbs.com "Riley Park" msj
 * Roles: msj | social | admin. No email is sent; the person signs in at /login
 * with their address and gets a code. Needs NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY in the environment (e.g. from .env.local).
 */
import { createClient } from "@supabase/supabase-js";

const [email, name = "", role = "msj"] = process.argv.slice(2);
if (!email || !["msj", "social", "admin"].includes(role)) {
  console.error('usage: npm run add-user -- <email> "<name>" <msj|social|admin>');
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

const { data, error } = await db.auth.admin.createUser({
  email: email.toLowerCase(),
  email_confirm: true,
  user_metadata: { name },
  app_metadata: { role },
});
if (error) {
  console.error(`could not add ${email}: ${error.message}`);
  process.exit(1);
}
console.log(`added ${email} as ${role} (${data.user.id})`);
