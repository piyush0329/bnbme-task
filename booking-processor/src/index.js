'use strict';

const express = require('express');
const { runMigrations }       = require('./db');
const { createBookingQueue, createBookingWorker } = require('./queue');
const { processBooking }      = require('./processor');
const { startPoller }         = require('./poller');
const apiRouter               = require('./api');

const PORT = parseInt(process.env.PORT || '3000', 10);

async function main() {
  // 1. Run DB migrations — safe to call on every boot (IF NOT EXISTS)
  console.log('[boot] running migrations...');
  await runMigrations();

  // 2. Start BullMQ worker — processes jobs from the queue
  console.log('[boot] starting worker...');
  const worker = createBookingWorker(async (job) => {
    await processBooking(job);
  });

  // 3. Start poller — polls PMS and enqueues jobs
  console.log('[boot] starting poller...');
  const queue = createBookingQueue();
  startPoller(queue);

  // 4. Start HTTP server — serves the REST API
  const app = express();
  app.use(express.json());
  app.use(apiRouter);

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.listen(PORT, () => {
    console.log(`[boot] API listening on port ${PORT}`);
  });

  // graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('[shutdown] closing worker and queue...');
    await worker.close();
    await queue.close();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[boot] fatal error:', err);
  process.exit(1);
});
