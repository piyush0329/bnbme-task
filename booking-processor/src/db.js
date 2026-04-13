'use strict';

const mysql = require('mysql2/promise');
const fs    = require('fs');
const path  = require('path');

let pool;

/**
 * Returns the shared connection pool.
 * Lazily created on first call.
 */
function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host:               process.env.MYSQL_HOST     || 'localhost',
      port:               parseInt(process.env.MYSQL_PORT || '3306', 10),
      user:               process.env.MYSQL_USER     || 'bnbme',
      password:           process.env.MYSQL_PASSWORD || 'bnbme_pass',
      database:           process.env.MYSQL_DATABASE || 'bnbme',
      waitForConnections: true,
      connectionLimit:    10,
      timezone:           'Z',          // always UTC
      dateStrings:        false,
    });
  }
  return pool;
}

/**
 * Runs init.sql once on startup.
 * Uses IF NOT EXISTS so it is safe to call on every boot.
 */
async function runMigrations() {
  const sql = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', 'init.sql'),
    'utf8'
  );

  const conn = await getPool().getConnection();
  try {
    // split on semicolons to execute each statement separately
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await conn.execute(stmt);
    }
    console.log('[db] migrations applied');
  } finally {
    conn.release();
  }
}

module.exports = { getPool, runMigrations };
