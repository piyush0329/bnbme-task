# bnbme Booking Sync System

A two-service booking synchronisation system:

- **PMS Simulator** — Go HTTP server that generates realistic, messy booking data
- **Booking Processor** — Node.js service that ingests, queues, and persists bookings

---

## Quick start

```bash
cp .env.example .env
docker-compose up --build
```

That's it. All four services (MySQL, Redis, PMS Simulator, Booking Processor) start in the correct order.

---

## API endpoints

All served by the booking-processor on port 3000.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/bookings` | All bookings, latest state. Supports `?page=&limit=` |
| GET | `/bookings/:id` | Single booking + full change history |
| GET | `/health` | Health check |

---

## Project structure

```
bnbme/
├── pms-simulator/          Go service
│   ├── main.go
│   └── Dockerfile
├── booking-processor/      Node.js service
│   ├── src/
│   │   ├── index.js        Entrypoint — boot sequence
│   │   ├── db.js           MySQL pool + migration runner
│   │   ├── queue.js        BullMQ queue + worker factory
│   │   ├── processor.js    Core upsert + history logic
│   │   ├── poller.js       PMS polling loop
│   │   └── api.js          Express REST routes
│   ├── migrations/
│   │   └── init.sql
│   └── Dockerfile
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Architecture decisions

### Polling interval: 30 seconds
Booking status changes (confirmed, cancelled) happen on the order of minutes in a real PMS workflow. 30 seconds gives near-real-time sync without hammering the PMS. The value is configurable via `POLL_INTERVAL_MS` in `.env`.

### Queue deduplication via `jobId = booking.id`
The PMS response intentionally includes duplicate records. Rather than filtering in the poller, duplicates are handled at the queue level: BullMQ silently drops a second `add()` for a `jobId` that already exists as a waiting or active job. This means duplicates in the same response collapse to a single DB write.

### Out-of-order guard on `updated_at`
The processor compares the incoming `updated_at` against the stored value before writing. If `incoming.updated_at <= existing.updated_at`, the job is skipped entirely. This makes the system correct under any job delivery order — workers can process jobs in any sequence and the final DB state is always the most recent version.

### `SELECT ... FOR UPDATE` row lock
Multiple BullMQ workers run concurrently. Without a row lock, two workers processing different jobs for the same `booking_id` could both read the current row, both decide to write, and race to completion — producing an incorrect final state. `FOR UPDATE` inside a transaction ensures only one worker holds the lock at a time.

### History append-only design
`booking_history` is never updated or deleted. A row is only inserted when `status`, `check_in`, or `check_out` changes — not on every re-processed duplicate. This keeps the history table meaningful as an audit log rather than a noise log.

### Migrations on boot
`init.sql` uses `CREATE TABLE IF NOT EXISTS`, so the Node.js service safely runs it on every container start. No external migration tool, no manual schema setup.

### `depends_on` with `service_healthy`
MySQL and Redis emit health probes. The booking-processor waits for both to be healthy before starting — preventing the boot-time crash that happens when Node.js tries to connect before the DB is ready.
