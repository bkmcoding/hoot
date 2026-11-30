import type { Item, Purchase } from "./types";

function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Derive the latest per-unit price from non-outlier priced purchases.
 */
export function deriveLatestPurchaseUnitPrice(
  purchases: Purchase[]
): number | undefined {
  const priced = [...purchases]
    .filter(
      (purchase) =>
        !purchase.isOutlier &&
        purchase.price !== undefined &&
        Number.isFinite(purchase.price) &&
        purchase.price > 0 &&
        Number.isFinite(purchase.quantity) &&
        purchase.quantity > 0
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  if (priced.length === 0) return undefined;
  const latest = priced[priced.length - 1];
  return roundCurrency((latest.price as number) / latest.quantity);
}

/**
 * Resolve an item's display/estimate unit price: explicit `lastPrice` wins so
 * direct Catalog edits take immediate effect, falling back to latest non-outlier
 * purchase unit price when cleared.
 */
export function resolveTypicalPrice(
  item: Pick<Item, "lastPrice" | "purchases">
): number | undefined {
  if (
    item.lastPrice !== undefined &&
    Number.isFinite(item.lastPrice) &&
    item.lastPrice >= 0
  ) {
    return roundCurrency(item.lastPrice);
  }
  return deriveLatestPurchaseUnitPrice(item.purchases);
}
