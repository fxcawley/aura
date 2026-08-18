import { readFileSync } from "node:fs";
import { IdentityMethod, Platform, PrismaClient } from "@aura/db";

const prisma = new PrismaClient();

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') inQuotes = false;
      else field += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (field || row.length) { row.push(field); rows.push(row); row = []; field = ""; }
      if (char === "\r" && text[index + 1] === "\n") index++;
    } else field += char;
  }
  if (field || row.length) rows.push([...row, field]);
  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.trim().toLowerCase());
  return rows.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? "").trim()])));
}

function normalizeName(displayName: string): string {
  return displayName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function spotifyArtistId(url: string | undefined): string | undefined {
  return url?.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?artist\/([A-Za-z0-9]+)/)?.[1];
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npm run import:csv -- path/to/leads.csv");
  const records = parseCsv(readFileSync(file, "utf8"));
  let created = 0;
  for (const record of records) {
    const displayName = record.artist_name;
    if (!displayName) continue;
    const externalId = spotifyArtistId(record.spotify_url);
    await prisma.artist.create({
      data: {
        displayName,
        normalizedName: normalizeName(displayName),
        countryCode: record.location?.match(/\b([A-Z]{2})\b/)?.[1] ?? null,
        primaryGenre: record.genre || null,
        ...(externalId
          ? { identities: { create: { platform: Platform.SPOTIFY, externalId, method: IdentityMethod.MANUAL } } }
          : {}),
      },
    });
    created++;
  }
  console.log(`Imported ${created} artists from ${file}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
