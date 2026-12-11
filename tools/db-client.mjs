/**
 * PostgreSQL query helper for the database demo.
 *
 * The Hoot database runs in the local `hoot-postgres` container. This module
 * runs psql inside that container, so the proof reads the same database the
 * API uses. It is read-only.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";

const PODMAN =
  process.env.PODMAN ??
  path.join(
    process.env.LOCALAPPDATA ?? "",
    "Programs",
    "Podman",
    "podman.exe"
  );
const CONTAINER = process.env.HOOT_DB_CONTAINER ?? "hoot-postgres";
const DATABASE = process.env.HOOT_DB ?? "hoot";
const USER = process.env.HOOT_DB_USER ?? "postgres";

export const DB_INFO = {
  container: CONTAINER,
  database: DATABASE,
  user: USER,
};

export const sqlLiteral = (value) => `'${String(value).replace(/'/g, "''")}'`;

export function query(sql) {
  const output = execFileSync(
    PODMAN,
    [
      "exec",
      CONTAINER,
      "psql",
      "-U",
      USER,
      "-d",
      DATABASE,
      "-t",
      "-A",
      "-F",
      "\t",
      "-c",
      sql,
    ],
    { encoding: "utf8", timeout: 15_000 }
  );
  return output
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
}

export function readCounts(householdId) {
  const id = sqlLiteral(householdId);
  const [row] = query(`
    SELECT
      (SELECT count(*) FROM "Items" WHERE "HouseholdId" = ${id}),
      (SELECT count(*) FROM "Purchases" WHERE "HouseholdId" = ${id}),
      (SELECT count(*) FROM "Items" WHERE "HouseholdId" = ${id} AND NOT "IsDeleted"),
      (SELECT count(*) FROM "Purchases" WHERE "HouseholdId" = ${id} AND NOT "IsDeleted");
  `);
  const [rowsItems, rowsPurchases, activeItems, activePurchases] = row
    .split("\t")
    .map(Number);
  return { rowsItems, rowsPurchases, activeItems, activePurchases };
}

export function readItem(householdId, itemId) {
  const [row] = query(`
    SELECT "Id", "Name", "LastPrice", "IsDeleted"
    FROM "Items"
    WHERE "HouseholdId" = ${sqlLiteral(householdId)}
      AND "Id" = ${sqlLiteral(itemId)};
  `);
  if (!row) return null;
  const [id, name, lastPrice, deleted] = row.split("\t");
  return {
    id,
    name,
    lastPrice: lastPrice ? Number(lastPrice) : null,
    isDeleted: deleted === "t",
  };
}

export function readPurchase(householdId, purchaseId) {
  const [row] = query(`
    SELECT "Id", "Date", "Quantity", "Price", "IsDeleted"
    FROM "Purchases"
    WHERE "HouseholdId" = ${sqlLiteral(householdId)}
      AND "Id" = ${sqlLiteral(purchaseId)};
  `);
  if (!row) return null;
  const [id, date, quantity, price, deleted] = row.split("\t");
  return {
    id,
    date,
    quantity: Number(quantity),
    price: price ? Number(price) : null,
    isDeleted: deleted === "t",
  };
}

export function itemSql(householdId, itemId) {
  return `SELECT "Id", "Name", "LastPrice", "IsDeleted"
FROM "Items"
WHERE "HouseholdId" = ${sqlLiteral(householdId)}
  AND "Id" = ${sqlLiteral(itemId)};`;
}

export function purchaseSql(householdId, purchaseId) {
  return `SELECT "Id", "Date", "Quantity", "Price", "IsDeleted"
FROM "Purchases"
WHERE "HouseholdId" = ${sqlLiteral(householdId)}
  AND "Id" = ${sqlLiteral(purchaseId)};`;
}
