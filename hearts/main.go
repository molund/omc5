// The hearts service: the hearts on Trackside's updates (https://clayton-clipper.olund.ca/trackside/), behind Caddy at
// https://comments.olund.ca/hearts/, beside Remark42. See README.md.
package main

import (
	"encoding/base64"
	"log"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func base64Decode(s string) ([]byte, error) { return base64.StdEncoding.DecodeString(s) }

func main() {
	cfg := config{
		hmacKey:       os.Getenv("HEARTS_HMAC_KEY"),
		sitemapURL:    env("SITEMAP_URL", "https://clayton-clipper.olund.ca/sitemap.xml"),
		datacenterURL: env("DATACENTER_URL", "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt"),
		relayURL:      env("RELAY_URL", "https://mask-api.icloud.com/egress-ip-ranges.csv"),
		origins:       strings.Split(env("ALLOW_ORIGINS", "https://clayton-clipper.olund.ca,http://localhost:5173"), ","),
	}
	if len(cfg.hmacKey) < 32 {
		log.Fatal("HEARTS_HMAC_KEY must be set, at least 32 characters (openssl rand -hex 32)")
	}
	for _, p := range strings.Split(env("TRUSTED_PROXIES", "172.16.0.0/12,10.0.0.0/8,192.168.0.0/16,127.0.0.0/8"), ",") {
		cfg.trusted = append(cfg.trusted, netip.MustParsePrefix(strings.TrimSpace(p)))
	}
	st, err := openStore(filepath.Join(env("DATA_DIR", "/data"), "hearts.db"))
	if err != nil {
		log.Fatal(err)
	}
	s := newServer(cfg, st)
	if err := s.refreshSlugs(); err != nil {
		log.Printf("sitemap: %v", err)
	}
	s.refreshNetworks()
	go func() {
		for range time.Tick(time.Hour) {
			s.sweep()
		}
	}()
	go func() {
		for range time.Tick(7 * 24 * time.Hour) {
			s.refreshNetworks()
		}
	}()
	addr := env("ADDR", ":8080")
	log.Printf("hearts on %s", addr)
	srv := &http.Server{Addr: addr, Handler: s.routes(), ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
