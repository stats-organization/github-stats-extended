import axios from "axios";

import {
  deleteOldRequests,
  getRecentRequests,
  pool,
} from "./common/database.ts";

/**
 * Processes URLs with a thread pool of given size using axios.get.
 *
 * @param urls An array of URLs to process.
 * @param poolSize The number of concurrent requests to process.
 * @returns A promise that resolves when all requests are processed.
 */
async function makeRequests(
  urls: Array<string>,
  poolSize: number,
): Promise<void> {
  const baseUrl =
    process.env["REPEAT_BASE_URL"] || process.env["VERCEL_BRANCH_URL"];
  if (!baseUrl) {
    throw new Error("Neither REPEAT_BASE_URL nor VERCEL_BRANCH_URL is set.");
  }

  // Shared iterator: each worker pulls the next unprocessed URL from it.
  const queue = urls.entries();

  /**
   * Worker function to process `urls`.
   */
  const worker = async (): Promise<void> => {
    for (const [idx, path] of queue) {
      const url = `https://${baseUrl}${path}`;
      try {
        if (idx % 10 === 0) {
          console.log(`Processing request ${idx + 1} out of ${urls.length}`);
        }
        await axios.get(url, {
          timeout: 10000,
          headers: { "x-bypass-store": "true" },
        });
      } catch (err) {
        console.error(
          `Error fetching ${url}:`,
          err instanceof Error ? err.message : "unknown error",
        );
      }
    }
  };

  const workers: Array<Promise<void>> = [];
  for (let i = 0; i < poolSize; i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
}

/**
 * Repeats requests made in the last 8 days (or configured interval), excluding those made in the last 11 hours (or configured interval).
 */
export async function repeatRecentRequests(): Promise<void> {
  if (!pool) {
    console.error("Postgres pool is not initialized.");
    return;
  }
  const maxInterval = process.env["DELETE_AFTER_HOURS"]
    ? `${process.env["DELETE_AFTER_HOURS"]} hours`
    : "8 days";
  const minInterval = process.env["UPDATE_AFTER_HOURS"]
    ? `${process.env["UPDATE_AFTER_HOURS"]} hours`
    : "11 hours";
  await deleteOldRequests(maxInterval);
  const urls = await getRecentRequests(minInterval, maxInterval);
  if (urls.length === 0) {
    console.log("No recent requests found.");
  } else {
    await makeRequests(urls, 4);
  }
}
