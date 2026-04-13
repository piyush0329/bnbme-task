'use strict';

const { Queue, Worker, QueueEvents } = require('bullmq');
const IORedis = require('ioredis');

const QUEUE_NAME = process.env.QUEUE_NAME || 'booking-sync';

/**
 * Shared Redis connection for BullMQ.
 * maxRetriesPerRequest: null is REQUIRED by BullMQ — it manages retries itself.
 */
function createRedisConnection() {
  return new IORedis({
    host:                 process.env.REDIS_HOST || 'localhost',
    port:                 parseInt(process.env.REDIS_PORT || '6379', 10),
    maxRetriesPerRequest: null,
  });
}

/**
 * Returns the BullMQ Queue used by the poller to enqueue jobs.
 */
function createBookingQueue() {
  return new Queue(QUEUE_NAME, {
    connection: createRedisConnection(),
    defaultJobOptions: {
      attempts:        5,
      backoff: {
        type:  'exponential',
        delay: 2000,          // 2s → 4s → 8s → 16s → 32s
      },
      removeOnComplete: true,
      removeOnFail:     false, // keep failed jobs for inspection
    },
  });
}

/**
 * Creates the BullMQ Worker that processes booking jobs.
 * @param {Function} processor  async (job) => void
 */
function createBookingWorker(processor) {
  const worker = new Worker(QUEUE_NAME, processor, {
    connection:  createRedisConnection(),
    concurrency: parseInt(process.env.WORKER_CONCURRENCY || '4', 10),
  });

  worker.on('completed', job => {
    console.log(`[worker] job ${job.id} (booking ${job.data.id}) completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[worker] job ${job?.id} (booking ${job?.data?.id}) failed: ${err.message}`);
  });

  return worker;
}

module.exports = { createBookingQueue, createBookingWorker, QUEUE_NAME };
