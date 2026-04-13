const express = require("express");

const app = express();
const PORT = 8080;

// ------------------ Sample Data ------------------
const firstNames = [
  "James", "Maria", "Ahmed", "Yuki", "Chen", "Sara", "Omar", "Priya",
  "Lucas", "Aisha", "Daniel", "Fatima", "Noah", "Lena", "Ravi", "Zara",
  "Carlos", "Nadia", "Kenji", "Sofia", "Ali", "Elena", "Ivan", "Nina",
  "Tariq", "Amara", "Diego", "Mei", "Viktor", "Layla",
];

const lastNames = [
  "Smith", "Garcia", "Hassan", "Tanaka", "Wei", "Al-Ameen", "Farouq", "Nair",
  "Martins", "Khan", "Müller", "Rossi", "Park", "Okafor", "Patel", "Dubois",
  "Santos", "Kim", "Ivanov", "Johansson", "Ali", "Nguyen", "Kowalski", "Silva",
  "Rahman", "Diallo", "Fernandez", "Zhang", "Petrov", "Andersen",
];

const statusProgression = {
  booked: "confirmed",
  confirmed: "cancelled",
  cancelled: "booked",
};

// ------------------ Helpers ------------------
function randomID() {
  return Math.floor(10000000 + Math.random() * 90000000).toString();
}

function randomName() {
  return (
    firstNames[Math.floor(Math.random() * firstNames.length)] +
    " " +
    lastNames[Math.floor(Math.random() * lastNames.length)]
  );
}

function randomDates() {
  const base = new Date();
  base.setUTCHours(0, 0, 0, 0);

  const checkIn = new Date(base);
  checkIn.setDate(base.getDate() + Math.floor(Math.random() * 60));

  const checkOut = new Date(checkIn);
  checkOut.setDate(checkIn.getDate() + Math.floor(Math.random() * 7) + 1);

  return {
    checkIn: checkIn.toISOString().slice(0, 10),
    checkOut: checkOut.toISOString().slice(0, 10),
  };
}

function randomStatus() {
  const n = Math.floor(Math.random() * 100);
  if (n < 50) return "booked";
  if (n < 85) return "confirmed";
  return "cancelled";
}

function shiftDates(checkIn) {
  const date = new Date(checkIn);
  const delta = Math.floor(Math.random() * 7) - 3;

  const newCheckIn = new Date(date);
  newCheckIn.setDate(date.getDate() + delta);

  const newCheckOut = new Date(newCheckIn);
  newCheckOut.setDate(newCheckIn.getDate() + Math.floor(Math.random() * 7) + 1);

  return {
    checkIn: newCheckIn.toISOString().slice(0, 10),
    checkOut: newCheckOut.toISOString().slice(0, 10),
  };
}

// ------------------ Store ------------------
class BookingStore {
  constructor(count) {
    this.bookings = new Map();

    const usedIDs = new Set();

    while (this.bookings.size < count) {
      const id = randomID();
      if (usedIDs.has(id)) continue;

      usedIDs.add(id);
      const { checkIn, checkOut } = randomDates();

      this.bookings.set(id, {
        id,
        guest_name: randomName(),
        check_in: checkIn,
        check_out: checkOut,
        status: randomStatus(),
        updated_at: new Date(
          Date.now() - Math.random() * 72 * 60 * 60 * 1000
        ).toISOString(),
      });
    }

    console.log(`Store initialized with ${count} bookings`);
  }

  mutate() {
    const ids = Array.from(this.bookings.keys());

    const count = Math.floor(Math.random() * 3) + 1;

    // shuffle
    ids.sort(() => Math.random() - 0.5);

    for (let i = 0; i < count && i < ids.length; i++) {
      const booking = this.bookings.get(ids[i]);
      let changed = false;

      // Status change (55%)
      if (Math.random() < 0.55) {
        booking.status = statusProgression[booking.status];
        changed = true;
      }

      // Date shift (35%)
      if (Math.random() < 0.35) {
        const { checkIn, checkOut } = shiftDates(booking.check_in);
        booking.check_in = checkIn;
        booking.check_out = checkOut;
        changed = true;
      }

      if (changed) {
        booking.updated_at = new Date().toISOString();
      }
    }
  }

  snapshot() {
    return Array.from(this.bookings.values()).map((b) => ({ ...b }));
  }
}

// ------------------ Init ------------------
const store = new BookingStore(20);

// ------------------ Routes ------------------
app.get("/bookings", async (req, res) => {
  const delay = Math.floor(Math.random() * 800) + 200;

  await new Promise((resolve) => setTimeout(resolve, delay));

  store.mutate();

  let bookings = store.snapshot();

  // Add duplicates
  const dupCount = Math.floor(Math.random() * 2) + 2;

  for (let i = 0; i < dupCount; i++) {
    const original =
      bookings[Math.floor(Math.random() * bookings.length)];
    bookings.push({ ...original });
  }

  // Shuffle response
  bookings.sort(() => Math.random() - 0.5);

  console.log(
    `GET /bookings — ${bookings.length} records (${dupCount} dupes) after ${delay}ms`
  );

  res.json(bookings);
});

app.get("/health", (req, res) => {
  res.send("ok");
});

// ------------------ Start Server ------------------
app.listen(PORT, () => {
  console.log(`PMS simulator running on http://localhost:${PORT}`);
});