'use strict';

const fetch = require('node-fetch');

const PMS_URL      = process.env.PMS_URL      || 'http://localhost:8080';
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL_MS || '30000', 10);
// 30s — balances near-real-time sync vs PMS load.
// Booking status changes happen on the order of minutes, so 30s gives
// timely updates without hammering the simulator.

/**
 * Starts the polling loop.
 * @param {import('bullmq').Queue} queue
 */
function startPoller(queue) {
  console.log(`[poller] starting — interval ${POLL_INTERVAL}ms, target ${PMS_URL}`);

  // poll immediately on start, then on interval
  poll(queue);
  setInterval(() => poll(queue), POLL_INTERVAL);
}

async function poll(queue) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000); // 10s timeout

    const res = await fetch(`${PMS_URL}/bookings`, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      console.error(`[poller] PMS returned ${res.status}`);
      return;
    }

    const bookings = await res.json();
    console.log(`[poller] received ${bookings.length} records from PMS`);

    let enqueued = 0;

    for (const booking of bookings) {
      // jobId = booking.id — BullMQ deduplicates: if a job with this ID is
      // already waiting or active, the new enqueue is silently dropped.
      // This collapses duplicates in the same PMS response to a single job.
      const job = await queue.add('process-booking', booking, {
        jobId: `booking_${booking.id}`,
      });

      if (job) enqueued++;
    }

    console.log(`[poller] enqueued ${enqueued} jobs (${bookings.length - enqueued} deduplicated)`);

  } catch (err) {
    // errors are logged but never fatal — the next interval will retry naturally
    if (err.name === 'AbortError') {
      console.error('[poller] PMS request timed out');
    } else {
      console.error('[poller] poll error:', err.message);
    }
  }
}

module.exports = { startPoller };