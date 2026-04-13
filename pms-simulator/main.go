package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"sync"
	"time"
)

type Booking struct {
	ID        string `json:"id"`
	GuestName string `json:"guest_name"`
	CheckIn   string `json:"check_in"`
	CheckOut  string `json:"check_out"`
	Status    string `json:"status"`
	UpdatedAt string `json:"updated_at"`
}

var firstNames = []string{
	"James", "Maria", "Ahmed", "Yuki", "Chen", "Sara", "Omar", "Priya",
	"Lucas", "Aisha", "Daniel", "Fatima", "Noah", "Lena", "Ravi", "Zara",
	"Carlos", "Nadia", "Kenji", "Sofia", "Ali", "Elena", "Ivan", "Nina",
	"Tariq", "Amara", "Diego", "Mei", "Viktor", "Layla",
}

var lastNames = []string{
	"Smith", "Garcia", "Hassan", "Tanaka", "Wei", "Al-Ameen", "Farouq", "Nair",
	"Martins", "Khan", "Müller", "Rossi", "Park", "Okafor", "Patel", "Dubois",
	"Santos", "Kim", "Ivanov", "Johansson", "Ali", "Nguyen", "Kowalski", "Silva",
	"Rahman", "Diallo", "Fernandez", "Zhang", "Petrov", "Andersen",
}

var statusProgression = map[string]string{
	"booked":    "confirmed",
	"confirmed": "cancelled",
	"cancelled": "booked",
}

func randomID(r *rand.Rand) string {
	return fmt.Sprintf("%08d", r.Intn(90000000)+10000000)
}

func randomName(r *rand.Rand) string {
	return firstNames[r.Intn(len(firstNames))] + " " + lastNames[r.Intn(len(lastNames))]
}

func randomDates(r *rand.Rand) (string, string) {
	base := time.Now().UTC().Truncate(24 * time.Hour)
	checkIn := base.Add(time.Duration(r.Intn(60)) * 24 * time.Hour)
	checkOut := checkIn.Add(time.Duration(r.Intn(7)+1) * 24 * time.Hour)
	return checkIn.Format("2006-01-02"), checkOut.Format("2006-01-02")
}

func randomStatus(r *rand.Rand) string {
	n := r.Intn(100)
	switch {
	case n < 50:
		return "booked"
	case n < 85:
		return "confirmed"
	default:
		return "cancelled"
	}
}

func shiftDates(r *rand.Rand, checkIn string) (string, string) {
	t, _ := time.Parse("2006-01-02", checkIn)
	delta := time.Duration(r.Intn(7)-3) * 24 * time.Hour
	newCheckIn := t.Add(delta)
	newCheckOut := newCheckIn.Add(time.Duration(r.Intn(7)+1) * 24 * time.Hour)
	return newCheckIn.Format("2006-01-02"), newCheckOut.Format("2006-01-02")
}

type bookingStore struct {
	mu       sync.Mutex
	bookings map[string]*Booking
	rng      *rand.Rand
}

func newStore(count int) *bookingStore {
	r := rand.New(rand.NewSource(time.Now().UnixNano()))
	store := &bookingStore{
		bookings: make(map[string]*Booking, count),
		rng:      r,
	}

	usedIDs := make(map[string]bool)
	for len(store.bookings) < count {
		id := randomID(r)
		if usedIDs[id] {
			continue
		}
		usedIDs[id] = true
		checkIn, checkOut := randomDates(r)
		store.bookings[id] = &Booking{
			ID:        id,
			GuestName: randomName(r),
			CheckIn:   checkIn,
			CheckOut:  checkOut,
			Status:    randomStatus(r),
			UpdatedAt: time.Now().UTC().Add(-time.Duration(r.Intn(72)) * time.Hour).Format(time.RFC3339),
		}
	}

	log.Printf("store initialised with %d random bookings", count)
	return store
}

func (s *bookingStore) mutate() {
	s.mu.Lock()
	defer s.mu.Unlock()

	ids := make([]string, 0, len(s.bookings))
	for id := range s.bookings {
		ids = append(ids, id)
	}

	count := s.rng.Intn(5) + 1
	s.rng.Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })

	for i := 0; i < count && i < len(ids); i++ {
		b := s.bookings[ids[i]]
		changed := false

		if s.rng.Float32() < 0.55 {
			b.Status = statusProgression[b.Status]
			changed = true
		}

		if s.rng.Float32() < 0.35 {
			b.CheckIn, b.CheckOut = shiftDates(s.rng, b.CheckIn)
			changed = true
		}

		if changed {
			b.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
		}
	}
}

func (s *bookingStore) snapshot() []*Booking {
	s.mu.Lock()
	defer s.mu.Unlock()

	result := make([]*Booking, 0, len(s.bookings))
	for _, b := range s.bookings {
		cp := *b
		result = append(result, &cp)
	}
	return result
}

func (s *bookingStore) handler(w http.ResponseWriter, r *http.Request) {
	delay := time.Duration(s.rng.Intn(800)+200) * time.Millisecond
	time.Sleep(delay)

	s.mutate()
	bookings := s.snapshot()

	dupCount := s.rng.Intn(2) + 2
	for i := 0; i < dupCount; i++ {
		original := bookings[s.rng.Intn(len(bookings))]
		dup := *original
		bookings = append(bookings, &dup)
	}

	s.rng.Shuffle(len(bookings), func(i, j int) {
		bookings[i], bookings[j] = bookings[j], bookings[i]
	})

	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(bookings); err != nil {
		log.Printf("encode error: %v", err)
	}

	log.Printf("GET /bookings — %d records (%d dupes) after %v",
		len(bookings), dupCount, delay.Round(time.Millisecond))
}

func main() {
	store := newStore(20)

	mux := http.NewServeMux()
	mux.HandleFunc("/bookings", store.handler)
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("ok"))
	})

	log.Println("PMS simulator listening on :8080")
	if err := http.ListenAndServe(":8080", mux); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
