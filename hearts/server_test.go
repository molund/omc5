package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"path/filepath"
	"strings"
	"testing"
	"time"

	altcha "github.com/altcha-org/altcha-lib-go"
)

const (
	sitemap = `<urlset><url><loc>https://x/trackside/</loc></url><url><loc>https://x/trackside/page/2/</loc></url>
<url><loc>https://x/trackside/span-50/</loc></url><url><loc>https://x/trackside/span-51/</loc></url></urlset>`
	datacenters = "203.0.113.0/24\n198.51.100.0/24\n"
	relays      = "198.51.100.64/27,CA,CA-BC,Vancouver,\n"
	home        = "192.0.2.10"
	client1     = "client-aaaaaaaaaaaaaaaa"
	client2     = "client-bbbbbbbbbbbbbbbb"
)

type harness struct {
	t   *testing.T
	s   *server
	h   http.Handler
	now time.Time
}

func newHarness(t *testing.T) *harness {
	st, err := openStore(filepath.Join(t.TempDir(), "hearts.db"))
	if err != nil {
		t.Fatal(err)
	}
	cfg := config{
		hmacKey: strings.Repeat("k", 64), sitemapURL: "sitemap", datacenterURL: "dc", relayURL: "relay",
		origins: []string{"https://clayton-clipper.olund.ca"},
		trusted: []netip.Prefix{netip.MustParsePrefix("172.16.0.0/12")},
	}
	// the real time: ALTCHA checks a challenge's expiry against the real clock too
	h := &harness{t: t, now: time.Now()}
	s := newServer(cfg, st)
	s.now = func() time.Time { return h.now }
	s.fetch = func(url string) (io.ReadCloser, error) {
		return io.NopCloser(strings.NewReader(map[string]string{"sitemap": sitemap, "dc": datacenters, "relay": relays}[url])), nil
	}
	if err := s.refreshSlugs(); err != nil {
		t.Fatal(err)
	}
	s.refreshNetworks()
	h.s, h.h = s, s.routes()
	return h
}

// do sends a request as if through Caddy, from the reader's IP.
func (h *harness) do(method, path, ip string, body any) (int, map[string]any) {
	var r io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = strings.NewReader(string(b))
	}
	req := httptest.NewRequest(method, path, r)
	req.RemoteAddr = "172.18.0.2:5555"
	req.Header.Set("X-Forwarded-For", ip)
	w := httptest.NewRecorder()
	h.h.ServeHTTP(w, req)
	var out map[string]any
	json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

// solved fetches a challenge and solves it, as the browser does: the salt, number and signature it sends back.
func (h *harness) solved(slug, client, ip string) map[string]any {
	code, ch := h.do("GET", "/challenge?slug="+slug+"&client="+client, ip, nil)
	if code != 200 {
		h.t.Fatalf("challenge: %d %v", code, ch)
	}
	if _, ok := ch["algorithm"]; ok {
		h.t.Fatalf("the challenge carries the algorithm: %v", ch)
	}
	sol, err := altcha.SolveChallenge(ch["challenge"].(string), ch["salt"].(string), altcha.SHA256, int(ch["maxNumber"].(float64)), 0, nil)
	if err != nil || sol == nil {
		h.t.Fatalf("solve: %v", err)
	}
	return map[string]any{"salt": ch["salt"], "number": sol.Number, "signature": ch["signature"]}
}

// body is a heart request: the browser, heart or not, and the solved challenge.
func body(client string, on bool, sol map[string]any) map[string]any {
	b := map[string]any{"client": client, "heart": on}
	for k, v := range sol {
		b[k] = v
	}
	return b
}

// heart hearts the update (on) or takes the heart back, as the browser does.
func (h *harness) heart(on bool, slug, client, ip string) (int, map[string]any) {
	return h.do("POST", "/"+slug, ip, body(client, on, h.solved(slug, client, ip)))
}

func TestHeartAndUnheart(t *testing.T) {
	h := newHarness(t)
	if code, out := h.heart(true, "span-50", client1, home); code != 200 || out["count"] != 1.0 || len(out) != 1 {
		t.Fatalf("heart: %d %v", code, out)
	}
	// hearting again changes nothing
	if code, out := h.heart(true, "span-50", client1, home); code != 200 || out["count"] != 1.0 {
		t.Fatalf("heart again: %d %v", code, out)
	}
	h.heart(true, "span-50", client2, home)
	code, out := h.do("POST", "/counts", home, map[string]any{"slugs": []string{"span-51", "span-50"}, "client": client1})
	if code != 200 || fmt.Sprint(out["hearts"]) != "[0 2]" || fmt.Sprint(out["hearted"]) != "[1]" {
		t.Fatalf("counts: %d %v", code, out)
	}
	if code, out := h.heart(false, "span-50", client1, home); code != 200 || out["count"] != 1.0 {
		t.Fatalf("unheart: %d %v", code, out)
	}
	if code, out := h.heart(false, "span-50", client1, home); code != 200 || out["count"] != 1.0 {
		t.Fatalf("unheart again: %d %v", code, out)
	}
}

func TestBadInput(t *testing.T) {
	h := newHarness(t)
	if code, _ := h.do("GET", "/challenge?slug=span-99&client="+client1, home, nil); code != 404 {
		t.Errorf("unknown update: %d", code)
	}
	if code, _ := h.do("GET", "/challenge?slug=page&client="+client1, home, nil); code != 404 {
		t.Errorf("a page of updates isn't an update: %d", code)
	}
	if code, _ := h.do("GET", "/challenge?slug=span-50&client=short", home, nil); code != 400 {
		t.Errorf("bad client: %d", code)
	}
	if code, _ := h.do("GET", "/challenge?slug=Span_50&client="+client1, home, nil); code != 400 {
		t.Errorf("bad slug: %d", code)
	}
}

func TestProofOfWork(t *testing.T) {
	h := newHarness(t)
	put := func(sol map[string]any) int {
		code, _ := h.do("POST", "/span-50", home, body(client1, true, sol))
		return code
	}
	if c := put(nil); c != 403 {
		t.Errorf("missing: %d", c)
	}
	if c := put(map[string]any{"salt": "x", "number": 1, "signature": "y"}); c != 403 {
		t.Errorf("garbage: %d", c)
	}
	sol := h.solved("span-50", client1, home)
	sol["number"] = sol["number"].(int) + 1
	if c := put(sol); c != 403 {
		t.Errorf("wrong number: %d", c)
	}
	sol = h.solved("span-50", client1, home)
	sol["salt"] = sol["salt"].(string) + "x"
	if c := put(sol); c != 403 {
		t.Errorf("salt changed: %d", c)
	}
	// solved for another update, or another browser
	if c := put(h.solved("span-51", client1, home)); c != 403 {
		t.Errorf("other update: %d", c)
	}
	if c := put(h.solved("span-50", client2, home)); c != 403 {
		t.Errorf("other browser: %d", c)
	}
	// expired
	sol = h.solved("span-50", client1, home)
	h.now = h.now.Add(challengeLife + time.Second)
	if c := put(sol); c != 403 {
		t.Errorf("expired: %d", c)
	}
	// good once, then reused
	sol = h.solved("span-50", client1, home)
	if c := put(sol); c != 200 {
		t.Errorf("good: %d", c)
	}
	if c := put(sol); c != 403 {
		t.Errorf("reused: %d", c)
	}
}

func TestDifficultyRises(t *testing.T) {
	h := newHarness(t)
	work := func() float64 {
		_, ch := h.do("GET", "/challenge?slug=span-50&client="+client1, home, nil)
		return ch["maxNumber"].(float64)
	}
	if w := work(); w != baseWork {
		t.Fatalf("base: %v", w)
	}
	for i := 0; i < stepEvery; i++ {
		h.heart(true, "span-50", client1, home)
		h.now = h.now.Add(3 * time.Second)
	}
	if w := work(); w != baseWork*10 {
		t.Fatalf("after %d: %v", stepEvery, w)
	}
	for i := 0; i < 1000; i++ {
		h.s.record(h.s.ipHash(netip.MustParseAddr(home)))
	}
	h.now = h.now.Add(2 * time.Minute)
	if w := work(); w != maxWork {
		t.Fatalf("capped: %v", w)
	}
	// an hour later it's back to the base
	h.now = h.now.Add(time.Hour)
	if w := work(); w != baseWork {
		t.Fatalf("an hour later: %v", w)
	}
}

func TestRateLimits(t *testing.T) {
	h := newHarness(t)
	ip := netip.MustParseAddr(home)
	for i := 0; i < perMinute; i++ {
		h.s.record(h.s.ipHash(ip))
	}
	if code, _ := h.do("GET", "/challenge?slug=span-50&client="+client1, home, nil); code != 429 {
		t.Errorf("per minute: %d", code)
	}
	h.now = h.now.Add(2 * time.Minute)
	// five browsers from one IP can heart an update; the sixth can't, but can still heart another
	for i := 0; i < clientsPerIP; i++ {
		if code, out := h.heart(true, "span-51", "client-"+strings.Repeat(string(rune('c'+i)), 16), home); code != 200 {
			t.Fatalf("browser %d: %d %v", i, code, out)
		}
	}
	if code, _ := h.heart(true, "span-51", client1, home); code != 429 {
		t.Errorf("sixth browser: %d", code)
	}
	if code, _ := h.heart(true, "span-50", client1, home); code != 200 {
		t.Errorf("another update: %d", code)
	}
}

func TestNetworks(t *testing.T) {
	h := newHarness(t)
	if code, out := h.do("GET", "/challenge?slug=span-50&client="+client1, "203.0.113.7", nil); code != 403 ||
		out["error"] != "Hearts can't be added from this network" {
		t.Errorf("data centre: %d %v", code, out)
	}
	if code, _ := h.do("POST", "/span-50", "203.0.113.7", body(client1, true, nil)); code != 403 {
		t.Errorf("data centre heart: %d", code)
	}
	// Private Relay inside a data-centre range is allowed
	if code, _ := h.heart(true, "span-50", client1, "198.51.100.70"); code != 200 {
		t.Errorf("Private Relay: %d", code)
	}
	// reading the counts is never blocked
	if code, _ := h.do("POST", "/counts", "203.0.113.7", map[string]any{"slugs": []string{"span-50"}}); code != 200 {
		t.Errorf("counts from a data centre: %d", code)
	}
	// X-Forwarded-For is only believed from the proxy
	req := httptest.NewRequest("GET", "/", nil)
	req.RemoteAddr = "192.0.2.99:1"
	req.Header.Set("X-Forwarded-For", "198.51.100.70")
	if ip := h.s.clientIP(req); ip.String() != "192.0.2.99" {
		t.Errorf("spoofed X-Forwarded-For believed: %v", ip)
	}
}

// views asks for the updates' views, as Mike's browsers do: nil if the answer leaves them out.
func (h *harness) views(ip string, slugs ...string) any {
	code, out := h.do("POST", "/counts", ip, map[string]any{"slugs": slugs, "client": client1, "views": true})
	if code != 200 {
		h.t.Fatalf("counts: %d %v", code, out)
	}
	return out["views"]
}

func TestViews(t *testing.T) {
	h := newHarness(t)
	seen := func(client, ip string, slugs ...string) {
		if code, out := h.do("POST", "/seen", ip, map[string]any{"slugs": slugs, "client": client}); code != 204 || out != nil {
			t.Fatalf("seen: %d %v", code, out)
		}
	}
	seen(client1, home, "span-50", "span-51", "span-50")
	seen(client1, home, "span-50") // once per browser
	seen(client2, home, "span-50", "no-such-update")
	seen(client2, "203.0.113.7", "span-51") // a data centre: not counted, and not told
	if v := fmt.Sprint(h.views(home, "span-51", "span-50", "no-such-update")); v != "[1 2 0]" {
		t.Errorf("views: %v", v)
	}
	// five browsers from one IP count for an update in a day; the sixth doesn't
	for i := 0; i < clientsPerIP+1; i++ {
		seen("client-"+strings.Repeat(string(rune('c'+i)), 16), "192.0.2.20", "span-51")
	}
	if v := fmt.Sprint(h.views(home, "span-51")); v != "[6]" {
		t.Errorf("views from one IP: %v", v)
	}
	// hidden from a reader who doesn't ask, until they're public
	_, out := h.do("POST", "/counts", home, map[string]any{"slugs": []string{"span-50"}, "client": client1})
	if _, ok := out["views"]; ok {
		t.Errorf("views without asking: %v", out)
	}
	h.s.cfg.publicViews = true
	_, out = h.do("POST", "/counts", home, map[string]any{"slugs": []string{"span-50"}, "client": client1})
	if fmt.Sprint(out["views"]) != "[2]" {
		t.Errorf("public views: %v", out)
	}
	if code, _ := h.do("POST", "/seen", home, map[string]any{"slugs": []string{"span-50"}, "client": "short"}); code != 400 {
		t.Errorf("bad client: %d", code)
	}
}

func TestRanges(t *testing.T) {
	s := parseRanges(strings.NewReader("10.0.0.0/24\n10.0.1.0/24\n# note\n2001:db8::/32\n10.0.0.5\nnonsense\n"))
	if s.len() != 1 {
		t.Errorf("merged into %d ranges", s.len())
	}
	for ip, want := range map[string]bool{"10.0.0.0": true, "10.0.1.255": true, "10.0.2.0": false, "9.255.255.255": false, "::ffff:10.0.0.9": true, "2001:db8::1": false} {
		if got := s.contains(netip.MustParseAddr(ip)); got != want {
			t.Errorf("%s: %v", ip, got)
		}
	}
}

func TestCORS(t *testing.T) {
	h := newHarness(t)
	for origin, want := range map[string]string{
		"https://clayton-clipper.olund.ca": "https://clayton-clipper.olund.ca",
		"https://evil.example":             "",
	} {
		req := httptest.NewRequest("POST", "/counts", strings.NewReader(`{"slugs":[]}`))
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "text/plain;charset=UTF-8")
		w := httptest.NewRecorder()
		h.h.ServeHTTP(w, req)
		if w.Code != 200 || w.Header().Get("Access-Control-Allow-Origin") != want {
			t.Errorf("%s: %d %v", origin, w.Code, w.Header())
		}
	}
}

// TestPayloads prints each call's request and answer, with their sizes (go test -run Payloads -v).
func TestPayloads(t *testing.T) {
	h := newHarness(t)
	show := func(name, req string, code int, body []byte) {
		t.Logf("%s\n  → %s (%d bytes)\n  ← %d %s (%d bytes)", name, req, len(req), code, strings.TrimSpace(string(body)), len(body))
	}
	call := func(method, path, body string) (int, []byte) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.RemoteAddr = "172.18.0.2:5555"
		req.Header.Set("X-Forwarded-For", home)
		w := httptest.NewRecorder()
		h.h.ServeHTTP(w, req)
		return w.Code, w.Body.Bytes()
	}
	h.heart(true, "span-50", client2, home)
	req := `{"slugs":["span-51","span-50"],"client":"` + client1 + `"}`
	code, b := call("POST", "/counts", req)
	show("POST /counts", req, code, b)
	path := "/challenge?slug=span-50&client=" + client1
	code, b = call("GET", path, "")
	show("GET "+path, "", code, b)
	rb, _ := json.Marshal(body(client1, true, h.solved("span-50", client1, home)))
	code, b = call("POST", "/span-50", string(rb))
	show("POST /span-50", string(rb), code, b)
	req = `{"slugs":["span-51","span-50"],"client":"` + client1 + `","views":true}`
	code, b = call("POST", "/counts", req)
	show("POST /counts (with views)", req, code, b)
	req = `{"slugs":["span-51","span-50"],"client":"` + client1 + `"}`
	code, b = call("POST", "/seen", req)
	show("POST /seen", req, code, b)
	code, b = call("POST", "/span-50", `{"client":"`+client1+`","heart":true}`)
	show("POST /span-50 (no proof of work)", "", code, b)
}
