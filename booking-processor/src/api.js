'use strict';

const express = require('express');
const { getPool } = require('./db');

const router = express.Router();

/**
 * GET /bookings
 * Returns latest state of all bookings.
 * Supports optional pagination: ?page=1&limit=20
 */
router.get('/bookings', async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page  || '1',  10));
    const limit = Math.min(100, parseInt(req.query.limit || '50', 10));
    const offset = (page - 1) * limit;

    const [rows] = await getPool().query(
      `SELECT id, guest_name, check_in, check_out, status, updated_at, created_at
       FROM bookings
       ORDER BY updated_at DESC
       LIMIT ${limit} OFFSET ${offset}`
    );

    const [[{ total }]] = await getPool().execute(
      'SELECT COUNT(*) AS total FROM bookings'
    );

    res.json({
      data:       rows,
      pagination: { page, limit, total },
    });
  } catch (err) {
    console.error('[api] GET /bookings error:', err.message);
    res.status(500).json({ error: 'internal server error' });
  }
});

/**
 * GET /bookings/:id
 * Returns latest state of a single booking + its change history.
 */
router.get('/bookings/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const [[booking]] = await getPool().execute(
      `SELECT id, guest_name, check_in, check_out, status, updated_at, created_at
       FROM bookings
       WHERE id = ?`,
      [id]
    );

    if (!booking) {
      return res.status(404).json({ error: 'booking not found' });
    }

    const [history] = await getPool().execute(
      `SELECT history_id, status, check_in, check_out, updated_at, recorded_at
       FROM booking_history
       WHERE booking_id = ?
       ORDER BY updated_at ASC`,
      [id]
    );

    res.json({ booking, history });
  } catch (err) {
    console.error(`[api] GET /bookings/${req.params.id} error:`, err.message);
    res.status(500).json({ error: 'internal server error' });
  }
});

module.exports = router;
