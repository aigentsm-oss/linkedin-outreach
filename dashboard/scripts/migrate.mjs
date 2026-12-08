// Run once per deploy:  DATABASE_URL=postgres://... npm run migrate
import { migrate } from "../lib/db.mjs";
await migrate();
console.log("migrated");
process.exit(0);
