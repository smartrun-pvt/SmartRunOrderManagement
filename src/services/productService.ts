import { supabase } from '../lib/supabaseClient';
import { withSkewRetry } from '../utils/supabaseHelper';
import { formatErrorMessage, sanitizeSearchTerm } from '../utils/orderHelpers';
import { clampInteger } from '../utils/securityHelpers';
import { Product } from '../types';

/**
 * Service for fetching inventory from `products` table.
 */

export async function fetchProductsList(
  search = '',
  category = 'all',
  page = 1,
  pageSize = 25
): Promise<{ products: Product[]; totalCount: number }> {
  let query = supabase
    .from('products')
    .select(
      'id, name, brand, category, subcategory, price, mrp, stock_quantity, in_stock, image_urls, unit, rating_avg',
      {
        count: 'exact',
      }
    );

  const term = sanitizeSearchTerm(search);
  if (term) {
    query = query.or(
      `name.ilike.%${term}%,brand.ilike.%${term}%,category.ilike.%${term}%`
    );
  }

  if (category && category !== 'all') {
    const safeCategory = sanitizeSearchTerm(category).slice(0, 64);
    if (safeCategory) {
      query = query.eq('category', safeCategory);
    }
  }

  const safePage = clampInteger(page, 1, 10000, 1);
  const safePageSize = clampInteger(pageSize, 1, 100, 25);
  const from = (safePage - 1) * safePageSize;
  const to = from + safePageSize - 1;
  query = query.range(from, to).order('stock_quantity', { ascending: true });

  const { data, count, error } = await withSkewRetry(() => query, 3, 600);

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to load products'));
  }

  return {
    products: (data || []) as Product[],
    totalCount: count || 0,
  };
}
