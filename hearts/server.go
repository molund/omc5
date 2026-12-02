package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	altcha "github.com/altcha-org/altcha-lib-go"
)

// The limits (see README.md).
const (
	perMinute       = 30               // hearts and un-hearts a minute from one IP
	clientsPerIP    = 5                // browsers hearting one update from one IP in a day
	stepEvery       = 10               // each this many hearts from an IP in the last hour makes the work 10× harder
	baseWork        = 50_000           // the proof of work's max number at the base level: about half a second on a phone
	maxWork         = 10_000_000       // the cap: about a minute on a phone
	challengeLife   = 5 * time.Minute  // how long a challenge can be solved and used
	keepIPs         = 30 * 24 * time.Hour
	sitemapLife     = 10 * time.Minute // how long the list of updates is trusted
	sitemapRetry    = time.Minute      // the soonest it's re-read for a slug it doesn't know
	maxSlugsPerPage = 50
)

var (
	slugRe   = regexp.MustCompile(`^[a-z0-9-]{1,200}$`)
	clientRe = regexp.MustCompile(`^[A-Za-z0-9-]{16,64}$`)
	locRe    = regexp.MustCompile(`<loc>[^<]*/trackside/([a-z0-9-]+)/</loc>`)
)

type config struct {
	hmacKey       string
	sitemapURL    string
	datacenterURL string
	relayURL      string
	origins       []string
	trusted       []netip.Prefix // proxies whose X-Forwarded-For is believed
}

type server struct {
	cfg   config
	store *store
	now   func() time.Time
	fetch func(url string) (io.ReadCloser, error)

	mu          sync.Mutex
	slugs       map[string]bool
	slugsAt     time.Time // when the sitemap was last read successfully
	slugsTried  time.Time // when it was last tried
	datacenters *rangeSet
	relays      *rangeSet
	salt        []byte
	saltDay     string
	activity    map[string][]time.Time // by IP hash: the hearts and un-hearts of the last hour
	used        map[string]time.Time   // solved challenges' salts, until they expire
}

func newServer(cfg config, st *store) *server {
	return &server{
		cfg:      cfg,
		store:    st,
		now:      time.Now,
		fetch:    httpFetch,
		activity: map[string][]time.Time{},
		used:     map[string]time.Time{},
	}
}

func httpFetch(url string) (io.ReadCloser, error) {
	c := &http.Client{Timeout: 30 * time.Second}
	r, err := c.Get(url)
	if err != nil {
		return nil, err
	}
	if r.StatusCode != http.StatusOK {
		r.Body.Close()
		return nil, errors.New(url + ": " + r.Status)
	}
	return r.Body, nil
}

// --- the lists it reads: the updates (Trackside's sitemap) and the networks (data centres, Private Relay) ---

func (s *server) refreshSlugs() error {
	s.mu.Lock()
	s.slugsTried = s.now()
	s.mu.Unlock()
	body, err := s.fetch(s.cfg.sitemapURL)
	if err != nil {
		return err
	}
	defer body.Close()
	b, err := io.ReadAll(io.LimitReader(body, 10<<20))
	if err != nil {
		return err
	}
	slugs := map[string]bool{}
	for _, m := range locRe.FindAllSubmatch(b, -1) {
		slugs[string(m[1])] = true
	}
	if len(slugs) == 0 {
		return errors.New("no updates in the sitemap")
	}
	s.mu.Lock()
	s.slugs, s.slugsAt = slugs, s.now()
	s.mu.Unlock()
	return nil
}

// knownSlug says whether the slug is an update on Trackside, re-reading the sitemap when the list is old, or when the
// slug is new to it (at most once a minute).
func (s *server) knownSlug(slug string) bool {
	s.mu.Lock()
	known, age, sinceTry := s.slugs[slug], s.now().Sub(s.slugsAt), s.now().Sub(s.slugsTried)
	s.mu.Unlock()
	if (age > sitemapLife || !known) && sinceTry > sitemapRetry {
		if err := s.refreshSlugs(); err != nil {
			log.Printf("sitemap: %v", err)
		}
		s.mu.Lock()
		known = s.slugs[slug]
		s.mu.Unlock()
	}
	return known
}

func (s *server) refreshNetworks() {
	load := func(url string) *rangeSet {
		if url == "" {
			return nil
		}
		body, err := s.fetch(url)
		if err != nil {
			log.Printf("networks: %v", err)
			return nil
		}
		defer body.Close()
		return parseRanges(body)
	}
	dc, relay := load(s.cfg.datacenterURL), load(s.cfg.relayURL)
	s.mu.Lock()
	defer s.mu.Unlock()
	// a list that can't be read keeps the last copy
	if dc != nil {
		s.datacenters = dc
	}
	if relay != nil {
		s.relays = relay
	}
	log.Printf("networks: %d data-centre ranges, %d Private Relay ranges", s.datacenters.len(), s.relays.len())
}

// blocked: an address in a data centre, unless it's one of Apple's Private Relay exits.
func (s *server) blocked(ip netip.Addr) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.datacenters.contains(ip) && !s.relays.contains(ip)
}

// --- the reader's IP, kept only as a hash with a salt that changes each day (UTC) ---

func (s *server) clientIP(r *http.Request) netip.Addr {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	peer = peer.Unmap()
	for _, p := range s.cfg.trusted {
		if p.Contains(peer) {
			// the address the proxy saw, the last one it added
			xff := r.Header.Get("X-Forwarded-For")
			if i := strings.LastIndex(xff, ","); i >= 0 {
				xff = xff[i+1:]
			}
			if a, err := netip.ParseAddr(strings.TrimSpace(xff)); err == nil {
				return a.Unmap()
			}
			break
		}
	}
	return peer
}

func (s *server) ipHash(ip netip.Addr) string {
	s.mu.Lock()
	day := s.now().UTC().Format("2006-01-02")
	if day != s.saltDay {
		s.salt = make([]byte, 32)
		rand.Read(s.salt)
		s.saltDay = day
	}
	salt := s.salt
	s.mu.Unlock()
	h := sha256.Sum256(append(append([]byte{}, salt...), ip.String()...))
	return hex.EncodeToString(h[:16])
}

// --- rate limits and the proof of work's difficulty ---

// recent is how many hearts and un-hearts the IP made in the window.
func (s *server) recent(ipHash string, window time.Duration) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	n, cut := 0, s.now().Add(-window)
	for _, t := range s.activity[ipHash] {
		if t.After(cut) {
			n++
		}
	}
	return n
}

func (s *server) record(ipHash string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.activity[ipHash] = append(s.activity[ipHash], s.now())
}

func (s *server) work(ipHash string) int64 {
	w := int64(baseWork)
	for i := 0; i < s.recent(ipHash, time.Hour)/stepEvery && w < maxWork; i++ {
		w *= 10
	}
	return min(w, maxWork)
}

// useSalt marks a solved challenge as used; false if it already was.
func (s *server) useSalt(salt string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.used[salt]; ok {
		return false
	}
	s.used[salt] = s.now().Add(challengeLife + time.Minute)
	return true
}

// sweep forgets what's no longer needed: old activity, expired salts, and IP hashes older than 30 days.
func (s *server) sweep() {
	s.mu.Lock()
	now := s.now()
	for k, ts := range s.activity {
		keep := ts[:0]
		for _, t := range ts {
			if now.Sub(t) < time.Hour {
				keep = append(keep, t)
			}
		}
		if len(keep) == 0 {
			delete(s.activity, k)
		} else {
			s.activity[k] = keep
		}
	}
	for k, t := range s.used {
		if now.After(t) {
			delete(s.used, k)
		}
	}
	s.mu.Unlock()
	if err := s.store.forgetIPs(now.Add(-keepIPs)); err != nil {
		log.Printf("sweep: %v", err)
	}
}

// --- HTTP ---

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok\n") })
	mux.HandleFunc("POST /counts", s.handleCounts)
	mux.HandleFunc("GET /challenge", s.handleChallenge)
	mux.HandleFunc("PUT /{slug}", s.handleSet(true))
	mux.HandleFunc("DELETE /{slug}", s.handleSet(false))
	return s.cors(mux)
}

func (s *server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Origin")
		origin := r.Header.Get("Origin")
		for _, o := range s.cfg.origins {
			if o == origin {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
				w.Header().Set("Access-Control-Max-Age", "86400")
				break
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func reply(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, msg string) { reply(w, status, map[string]string{"error": msg}) }

func readJSON(r *http.Request, v any) error {
	return json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(v)
}

func (s *server) handleCounts(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Slugs  []string `json:"slugs"`
		Client string   `json:"client"`
	}
	if readJSON(r, &in) != nil || len(in.Slugs) > maxSlugsPerPage {
		fail(w, http.StatusBadRequest, "Bad request")
		return
	}
	slugs := in.Slugs[:0]
	for _, v := range in.Slugs {
		if slugRe.MatchString(v) {
			slugs = append(slugs, v)
		}
	}
	client := in.Client
	if !clientRe.MatchString(client) {
		client = ""
	}
	counts, mine, err := s.store.counts(slugs, client)
	if err != nil {
		log.Printf("counts: %v", err)
		fail(w, http.StatusInternalServerError, "Hearts are unavailable")
		return
	}
	reply(w, http.StatusOK, map[string]any{"counts": counts, "mine": mine})
}

// gate runs the checks a heart or a challenge for one has to pass; false (with the answer sent) if it fails.
func (s *server) gate(w http.ResponseWriter, slug, client string, ip netip.Addr) bool {
	switch {
	case !clientRe.MatchString(client) || !slugRe.MatchString(slug):
		fail(w, http.StatusBadRequest, "Bad request")
	case !s.knownSlug(slug):
		fail(w, http.StatusNotFound, "No such update")
	case s.blocked(ip):
		fail(w, http.StatusForbidden, "Hearts can't be added from this network")
	case s.recent(s.ipHash(ip), time.Minute) >= perMinute:
		fail(w, http.StatusTooManyRequests, "Too many hearts; try again in a minute")
	default:
		return true
	}
	return false
}

func (s *server) handleChallenge(w http.ResponseWriter, r *http.Request) {
	slug, client, ip := r.URL.Query().Get("slug"), r.URL.Query().Get("client"), s.clientIP(r)
	if !s.gate(w, slug, client, ip) {
		return
	}
	expires := s.now().Add(challengeLife)
	ch, err := altcha.CreateChallenge(altcha.ChallengeOptions{
		HMACKey:   s.cfg.hmacKey,
		MaxNumber: s.work(s.ipHash(ip)),
		Expires:   &expires,
		// the challenge is good only for this update and this browser
		Params: map[string][]string{"slug": {slug}, "client": {client}},
	})
	if err != nil {
		log.Printf("challenge: %v", err)
		fail(w, http.StatusInternalServerError, "Hearts are unavailable")
		return
	}
	reply(w, http.StatusOK, ch)
}

func (s *server) handleSet(on bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		slug, ip := r.PathValue("slug"), s.clientIP(r)
		var in struct {
			Client string `json:"client"`
			Altcha string `json:"altcha"`
		}
		if readJSON(r, &in) != nil {
			fail(w, http.StatusBadRequest, "Bad request")
			return
		}
		if !s.gate(w, slug, in.Client, ip) {
			return
		}
		if !s.verify(in.Altcha, slug, in.Client) {
			fail(w, http.StatusForbidden, "The check failed; try again")
			return
		}
		h := s.ipHash(ip)
		s.record(h)
		if on {
			already, err := s.store.has(slug, in.Client)
			if err == nil && !already {
				var n int
				if n, err = s.store.clientsFromIP(slug, h); err == nil && n >= clientsPerIP {
					fail(w, http.StatusTooManyRequests, "Too many hearts from this network for this update")
					return
				}
			}
			if err != nil {
				log.Printf("set: %v", err)
				fail(w, http.StatusInternalServerError, "Hearts are unavailable")
				return
			}
		}
		n, err := s.store.set(slug, in.Client, h, on, s.now())
		if err != nil {
			log.Printf("set: %v", err)
			fail(w, http.StatusInternalServerError, "Hearts are unavailable")
			return
		}
		reply(w, http.StatusOK, map[string]any{"count": n, "mine": on})
	}
}

// verify checks a solved challenge: signed by us, not expired, for this update and browser, and not used before.
func (s *server) verify(payload, slug, client string) bool {
	if payload == "" {
		return false
	}
	ok, err := altcha.VerifySolutionSafe(payload, s.cfg.hmacKey, true)
	if err != nil || !ok {
		return false
	}
	var p altcha.Payload
	if b, err := base64Decode(payload); err != nil || json.Unmarshal(b, &p) != nil {
		return false
	}
	params := altcha.ExtractParams(p)
	if params.Get("slug") != slug || params.Get("client") != client {
		return false
	}
	// expiry is checked above; a challenge without one isn't ours
	if exp, err := strconv.ParseInt(params.Get("expires"), 10, 64); err != nil || s.now().Unix() > exp {
		return false
	}
	return s.useSalt(p.Salt)
}
