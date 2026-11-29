import AsyncStorage from "@react-native-async-storage/async-storage";

// A copy of the data each screen needs to work without internet (the user's
// businesses, the subscription, products and customers), refreshed every
// time it loads online. When a load fails, screens fall back to this copy
// instead of showing nothing.

const PREFIX = "ezbz_cache_";

export async function readCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeCache(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // A full or unavailable storage only costs the offline copy.
  }
}

// On sign-out, so the next person on a shared device doesn't inherit the
// last user's saved business data. The offline sales queue is kept.
export async function clearCache(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // Nothing else to do if storage is unavailable.
  }
}

type ReadResult<T> = { data: T | null; error: unknown };

// Runs a read; saves the result when it works, otherwise returns the last
// saved copy (fromCache: true) so the screen can still be used offline.
export async function cachedRead<T>(
  key: string,
  run: () => PromiseLike<ReadResult<T>>,
): Promise<{ data: T | null; fromCache: boolean; error: unknown }> {
  let result: ReadResult<T>;
  try {
    result = await run();
  } catch (error) {
    result = { data: null, error };
  }
  if (!result.error) {
    await writeCache(key, result.data);
    return { data: result.data, fromCache: false, error: null };
  }
  const cached = await readCache<T>(key);
  return { data: cached ?? result.data, fromCache: cached != null, error: result.error };
}

// True when a request failed because the server couldn't be reached at all,
// as opposed to the server answering with an error.
export function isNetworkError(error: unknown): boolean {
  const message = String((error as any)?.message ?? error ?? "").toLowerCase();
  return (
    message.includes("network request failed") ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("load failed") ||
    message.includes("fetch failed") ||
    message.includes("network error") ||
    message.includes("timed out") ||
    message.includes("timeout")
  );
}
