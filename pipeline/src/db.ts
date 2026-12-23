import "./env";
import postgres from "postgres";

export function connect(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
    process.exit(1);
  }
  return postgres(url, { max: 1, onnotice: () => {} });
}
