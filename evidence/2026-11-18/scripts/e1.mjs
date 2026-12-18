import postgres from "postgres";
const ids = ["e5409058-f5ce-4378-bb80-0b5dab35cce0", "69895e27-c228-4379-a2c1-1a65107f0629"];
for (const key of ["DATABASE_URL", "DATABASE_URL_DOCKER"]) {
  const url = process.env[key];
  if (!url) { console.log(`${key}: not set`); continue; }
  const u = new URL(url);
  console.log(`== ${key}: host=${u.hostname} port=${u.port} db=${u.pathname.slice(1)}`);
  const host = u.hostname === "host.docker.internal" ? "127.0.0.1" : u.hostname;
  u.hostname = host;
  const sql = postgres(u.toString(), { ssl: false, connect_timeout: 5, onnotice: () => {} });
  try {
    const [{ count }] = await sql`select count(*)::int from scan_jobs`;
    console.log(`scan_jobs total rows: ${count}`);
    for (const id of ids) {
      const r = await sql`select id, mode, status, created_at from scan_jobs where id = ${id}`;
      console.log(`${id}: ${r.length ? JSON.stringify(r[0]) : "NOT FOUND"}`);
    }
  } catch (e) { console.log(`query failed: ${e.message}`); }
  await sql.end();
}
