'use strict';

const { getPool } = require('./db');

// MySQL deadlock error code
const ER_LOCK_DEADLOCK = 1213;

// Max immediate retries on deadlock before letting BullMQ handle it
const MAX_DEADLOCK_RETRIES = 3;

/**
 * Processes a single booking job.
 *
 * Guarantees:
 *  1. Idempotent — re-processing the same payload never corrupts data.
 *  2. Out-of-order safe — an older updated_at never overwrites a newer one.
 *  3. History accuracy — booking_history only gains a row on real field changes.
 *  4. Concurrency safe — SELECT FOR UPDATE prevents race conditions between workers.
 *  5. Deadlock resilient — retries immediately up to 3x before escalating to BullMQ.
 */
async function processBooking(job) {
  let attempt = 0;

  while (true) {
    try {
      await _processBookingOnce(job.data);
      return; // success — exit the retry loop
    } catch (err) {
      const isDeadlock = err.errno === ER_LOCK_DEADLOCK;

      if (isDeadlock && attempt < MAX_DEADLOCK_RETRIES) {
        attempt++;
        // small random backoff: 50–150ms — staggers workers so they don't
        // deadlock again immediately on the next attempt
        const backoff = Math.floor(Math.random() * 100) + 50;
        console.warn(
          `[processor] deadlock on booking ${job.data.id} — retry ${attempt}/${MAX_DEADLOCK_RETRIES} in ${backoff}ms`
        );
        await sleep(backoff);
        continue;
      }

      // not a deadlock, or retries exhausted — let BullMQ handle it
      throw err;
    }
  }
}

async function _processBookingOnce(incoming) {
  // normalise updated_at to a JS Date for comparison
  const incomingUpdatedAt = new Date(incoming.updated_at);

  const pool = getPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // --- 1. Read current row with an exclusive row lock ---
    const [rows] = await conn.execute(
      `SELECT id, guest_name, check_in, check_out, status, updated_at
       FROM bookings
       WHERE id = ?
       FOR UPDATE`,
      [incoming.id]
    );

    const existing = rows[0] || null;

    if (!existing) {
      // --- 2a. Brand new booking — insert into both tables ---
      await conn.execute(
        `INSERT INTO bookings (id, guest_name, check_in, check_out, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [incoming.id, incoming.guest_name, incoming.check_in,
         incoming.check_out, incoming.status, incomingUpdatedAt]
      );

      await insertHistory(conn, incoming, incomingUpdatedAt);
      console.log(`[processor] INSERT booking ${incoming.id} (new)`);

    } else {
      const existingUpdatedAt = new Date(existing.updated_at);

      // --- 2b. Out-of-order guard — skip stale updates entirely ---
      if (incomingUpdatedAt <= existingUpdatedAt) {
        console.log(`[processor] SKIP booking ${incoming.id} — incoming updated_at not newer`);
        await conn.rollback();
        return;
      }

      // --- 2c. Newer update — apply to bookings table ---
      await conn.execute(
        `UPDATE bookings
         SET guest_name = ?, check_in = ?, check_out = ?, status = ?, updated_at = ?
         WHERE id = ?`,
        [incoming.guest_name, incoming.check_in, incoming.check_out,
         incoming.status, incomingUpdatedAt, incoming.id]
      );

      // --- 2d. Only write history if something meaningful changed ---
      const hasChange =
        incoming.status    !== existing.status                       ||
        incoming.check_in  !== formatDate(existing.check_in)        ||
        incoming.check_out !== formatDate(existing.check_out);

      if (hasChange) {
        await insertHistory(conn, incoming, incomingUpdatedAt);
        console.log(`[processor] UPDATE booking ${incoming.id} + history row`);
      } else {
        console.log(`[processor] UPDATE booking ${incoming.id} (timestamp only, no history)`);
      }
    }

    await conn.commit();

  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// --- helpers ---

async function insertHistory(conn, booking, updatedAt) {
  await conn.execute(
    `INSERT INTO booking_history
       (booking_id, guest_name, check_in, check_out, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [booking.id, booking.guest_name, booking.check_in,
     booking.check_out, booking.status, updatedAt]
  );
}

/**
 * MySQL DATE columns come back as JS Date objects from mysql2.
 * Convert to YYYY-MM-DD string for comparison with the PMS string values.
 */
function formatDate(d) {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

module.exports = { processBooking };