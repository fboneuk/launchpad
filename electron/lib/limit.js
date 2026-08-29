'use strict';

/**
 * Map over items with a bounded number of concurrent workers.
 * Scanning spawns a plutil per bundle; unbounded that is hundreds of
 * processes at once, which is slower than a modest pool and can hit the
 * process limit on a busy machine.
 */
async function mapLimit(items, concurrency, fn) {
  const results = new Array(items.length);
  let next = 0;

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });

  await Promise.all(workers);
  return results;
}

module.exports = { mapLimit };
