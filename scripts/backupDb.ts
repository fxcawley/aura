import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const directory = join(process.cwd(), "backups");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const destination = join(directory, `aura-${stamp}.sql`);
const dump = spawnSync(
  "docker",
  ["compose", "-f", "ops/docker-compose.yml", "exec", "-T", "postgres", "pg_dump", "-U", "aura", "aura"],
  { encoding: "utf8" }
);

if (dump.error || dump.status !== 0) {
  console.error(dump.error?.message ?? dump.stderr ?? "Postgres backup failed.");
  process.exit(1);
}

mkdirSync(directory, { recursive: true });
writeFileSync(destination, dump.stdout);
console.log(`Backed up to ${destination}`);
