package main

import (
	"bufio"
	"io"
	"net/netip"
	"slices"
	"strings"
)

// rangeSet is a set of IPv4 addresses as sorted, merged ranges, searched in O(log n). Built from CIDR lists: X4BNet's
// data-centre ranges (one CIDR a line) and Apple's iCloud Private Relay egress ranges (CSV, the CIDR first).
type rangeSet struct{ lo, hi []uint32 }

func v4(a netip.Addr) (uint32, bool) {
	a = a.Unmap()
	if !a.Is4() {
		return 0, false
	}
	b := a.As4()
	return uint32(b[0])<<24 | uint32(b[1])<<16 | uint32(b[2])<<8 | uint32(b[3]), true
}

// parseRanges reads one CIDR (or bare address) at the start of each line, before any comma; IPv6 and anything it can't
// read is skipped.
func parseRanges(r io.Reader) *rangeSet {
	type span struct{ lo, hi uint32 }
	var spans []span
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 64*1024), 1024*1024)
	for sc.Scan() {
		field, _, _ := strings.Cut(strings.TrimSpace(sc.Text()), ",")
		if field == "" || strings.HasPrefix(field, "#") {
			continue
		}
		p, err := netip.ParsePrefix(field)
		if err != nil {
			a, err := netip.ParseAddr(field)
			if err != nil {
				continue
			}
			p = netip.PrefixFrom(a, a.BitLen())
		}
		lo, ok := v4(p.Masked().Addr())
		if !ok {
			continue
		}
		hi := lo | uint32((uint64(1)<<(32-p.Bits()))-1)
		spans = append(spans, span{lo, hi})
	}
	slices.SortFunc(spans, func(a, b span) int {
		if a.lo < b.lo {
			return -1
		}
		if a.lo > b.lo {
			return 1
		}
		return 0
	})
	s := &rangeSet{}
	for _, sp := range spans {
		n := len(s.hi)
		if n > 0 && uint64(sp.lo) <= uint64(s.hi[n-1])+1 {
			s.hi[n-1] = max(s.hi[n-1], sp.hi)
			continue
		}
		s.lo, s.hi = append(s.lo, sp.lo), append(s.hi, sp.hi)
	}
	return s
}

func (s *rangeSet) contains(a netip.Addr) bool {
	if s == nil {
		return false
	}
	x, ok := v4(a)
	if !ok {
		return false
	}
	// the last range starting at or before x
	i, found := slices.BinarySearch(s.lo, x)
	if !found {
		i--
	}
	return i >= 0 && x <= s.hi[i]
}

func (s *rangeSet) len() int {
	if s == nil {
		return 0
	}
	return len(s.lo)
}
