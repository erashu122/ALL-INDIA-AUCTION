import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import pg from "pg";

const productionDomain = "all-india-auction-tzwn.vercel.app";
const productionBranchDomain = "all-india-auction-tzwn-git-main-erashu122s-projects.vercel.app";
const productionProjectId = "prj_HjeOT3z0ErLqisbmPl2kTlJwm6lX";
const isProductionProject = process.env.VERCEL_PROJECT_ID
  ? process.env.VERCEL_PROJECT_ID === productionProjectId
  : process.env.VERCEL_PROJECT_PRODUCTION_URL === productionDomain
    || process.env.VERCEL_BRANCH_URL === productionBranchDomain;

if (process.env.VERCEL_ENV === "production" && isProductionProject) {
  const runtimeUrl = process.env.DATABASE_URL;
  let migrationUrl;
  try {
    migrationUrl = new URL(runtimeUrl);
    if (!["postgres:", "postgresql:"].includes(migrationUrl.protocol)
      || !["db.prisma.io", "pooled.db.prisma.io"].includes(migrationUrl.hostname)) {
      throw new Error("Unexpected database provider");
    }
  } catch {
    console.error("Production schema check requires the live project's Prisma Postgres DATABASE_URL.");
    process.exit(1);
  }
  // Prisma Postgres uses identical credentials on its direct and pooled hosts.
  migrationUrl.hostname = "db.prisma.io";
  const require = createRequire(import.meta.url);
  const prismaPackage = require("prisma/package.json");
  const prismaCli = join(dirname(require.resolve("prisma/package.json")), prismaPackage.bin.prisma);
  const migration = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: migrationUrl.href },
    stdio: ["ignore", "inherit", "inherit"],
    timeout: 120_000,
  });
  if (migration.error || migration.status !== 0) {
    console.error("Production deployment stopped because Prisma migrations did not complete.");
    process.exit(1);
  }

  const client = new pg.Client({ connectionString: runtimeUrl, connectionTimeoutMillis: 10_000, query_timeout: 10_000 });
  try {
    await client.connect();
    await client.query('SELECT "gmbApprovalRequired", "vendorDocumentRequired" FROM "Auction" LIMIT 0');
    await client.query('SELECT "participationId", "verifiedAt" FROM "VendorVerificationDocument" LIMIT 0');
    await client.query('SELECT "participationId", "auctionItemId", "allowed" FROM "LotBidPermission" LIMIT 0');
    await client.query('SELECT "email", "phone" FROM "PublicSupportContact" LIMIT 0');
    console.log("Verified the production runtime database supports auction workflows and public support settings.");
  } catch (error) {
    console.error("Production runtime schema check failed.", error.code ?? error.name);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
