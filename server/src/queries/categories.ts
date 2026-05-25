import { query, categoriesPath } from '../db';
import type { SymbolCategory } from '@shared/types';

export async function queryCategories(
  pathOverride?: string,
): Promise<SymbolCategory[]> {
  const file = pathOverride ?? categoriesPath;
  return query<SymbolCategory>(
    `SELECT symbol, category FROM read_csv('${file}', header=true)`,
  );
}
