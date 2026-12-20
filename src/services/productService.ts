import { supabase } from '../lib/supabaseClient';
import { withSkewRetry } from '../utils/supabaseHelper';
import { formatErrorMessage, sanitizeSearchTerm } from '../utils/orderHelpers';
import { Product } from '../types';

/**
 * Service for fetching inventory and low-stock products from `products` table.
 */

export async function fetchLowStockProducts(threshold = 20): Promise<Product[]> {
  const { data, error } = await withSkewRetry(
    () =>
      supabase
        .from('products')
        .select('id, name, brand, category, subcategory, price, mrp, stock_quantity, in_stock, image_urls, unit')
        .or(`stock_quantity.lte.${threshold},in_stock.eq.false`)
        .order('stock_quantity', { ascending: true })
        .limit(20),
    3,
    600
  );

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to load low-stock products'));
  }

  return (data || []) as Product[];
}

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

  if (category !== 'all') {
    query = query.eq('category', category);
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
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
