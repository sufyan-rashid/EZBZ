// Supabase returns at most 1,000 rows per request. A shop can have more
// products, customers or sales than that (a pharmacy often has thousands of
// medicines), and anything past the first 1,000 would silently go missing.
// This reads page after page until the last one comes back short.
//
// `make` must build a fresh query each time (a query can only run once).
// Rows are also sorted by id, so ties in the screen's own order (two
// products with the same name) can't make a row repeat or vanish between
// pages.

const PAGE = 1000;

type Page<T> = { data: T[] | null; error: { message: string } | null };

type Pageable<T> = {
  order: (column: string, options?: { ascending?: boolean }) => Pageable<T>;
  range: (from: number, to: number) => PromiseLike<Page<T>>;
};

export async function fetchAll<T>(make: () => unknown): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const query = make() as Pageable<T>;
    const { data, error } = await query.order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) return { data: rows.length ? rows : null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { data: rows, error: null };
  }
}
