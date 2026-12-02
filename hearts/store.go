package main

import (
	"database/sql"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// store keeps the hearts in SQLite: one row per update and browser. ip_hash is the hearting IP, hashed with the day's
// salt (so it only matches within a day), and blanked after 30 days.
type store struct{ db *sql.DB }

func openStore(path string) (*store, error) {
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`
		CREATE TABLE IF NOT EXISTS hearts (
			slug    TEXT    NOT NULL,
			client  TEXT    NOT NULL,
			ip_hash TEXT    NOT NULL,
			time    INTEGER NOT NULL,
			PRIMARY KEY (slug, client)
		);
		CREATE INDEX IF NOT EXISTS hearts_slug_ip ON hearts (slug, ip_hash);`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &store{db}, nil
}

func placeholders(n int) string { return strings.TrimSuffix(strings.Repeat("?,", n), ",") }

// counts gives each slug's hearts (only those with any) and which of them this client has hearted.
func (s *store) counts(slugs []string, client string) (map[string]int, []string, error) {
	counts := map[string]int{}
	mine := []string{}
	if len(slugs) == 0 {
		return counts, mine, nil
	}
	args := make([]any, len(slugs))
	for i, v := range slugs {
		args[i] = v
	}
	rows, err := s.db.Query(`SELECT slug, COUNT(*) FROM hearts WHERE slug IN (`+placeholders(len(slugs))+`) GROUP BY slug`, args...)
	if err != nil {
		return nil, nil, err
	}
	for rows.Next() {
		var slug string
		var n int
		if err := rows.Scan(&slug, &n); err != nil {
			rows.Close()
			return nil, nil, err
		}
		counts[slug] = n
	}
	rows.Close()
	if client == "" {
		return counts, mine, nil
	}
	rows, err = s.db.Query(`SELECT slug FROM hearts WHERE client = ? AND slug IN (`+placeholders(len(slugs))+`)`,
		append([]any{client}, args...)...)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var slug string
		if err := rows.Scan(&slug); err != nil {
			return nil, nil, err
		}
		mine = append(mine, slug)
	}
	return counts, mine, rows.Err()
}

func (s *store) has(slug, client string) (bool, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM hearts WHERE slug = ? AND client = ?`, slug, client).Scan(&n)
	return n > 0, err
}

// clientsFromIP is how many browsers have hearted the update from this IP today.
func (s *store) clientsFromIP(slug, ipHash string) (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM hearts WHERE slug = ? AND ip_hash = ?`, slug, ipHash).Scan(&n)
	return n, err
}

func (s *store) set(slug, client, ipHash string, on bool, now time.Time) (int, error) {
	var err error
	if on {
		_, err = s.db.Exec(`INSERT OR IGNORE INTO hearts (slug, client, ip_hash, time) VALUES (?, ?, ?, ?)`,
			slug, client, ipHash, now.Unix())
	} else {
		_, err = s.db.Exec(`DELETE FROM hearts WHERE slug = ? AND client = ?`, slug, client)
	}
	if err != nil {
		return 0, err
	}
	var n int
	err = s.db.QueryRow(`SELECT COUNT(*) FROM hearts WHERE slug = ?`, slug).Scan(&n)
	return n, err
}

// forgetIPs blanks the IP hashes of hearts older than the cutoff.
func (s *store) forgetIPs(before time.Time) error {
	_, err := s.db.Exec(`UPDATE hearts SET ip_hash = '' WHERE time < ? AND ip_hash != ''`, before.Unix())
	return err
}
