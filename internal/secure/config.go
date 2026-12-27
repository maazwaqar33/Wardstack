// Package secure contains shared configuration checks for the Linux services.
package secure

import (
	"crypto/tls"
	"crypto/x509"
	"errors"
	"io"
	"net/netip"
	"os"
	"strings"
)

func Address(s string) (netip.AddrPort, error) {
	addr, err := netip.ParseAddrPort(s)
	ip := addr.Addr().Unmap()
	if err != nil || addr.Port() == 0 || ip.Zone() != "" || (!ip.IsPrivate() && !ip.IsLoopback()) {
		return netip.AddrPort{}, errors.New("expected private or loopback IP and nonzero port")
	}
	return netip.AddrPortFrom(ip, addr.Port()), nil
}

func Network(raw string) (netip.Prefix, error) {
	p, err := netip.ParsePrefix(raw)
	if err == nil && p == p.Masked() {
		for _, block := range []string{"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "fc00::/7", "::1/128"} {
			parent := netip.MustParsePrefix(block)
			if p.Bits() >= parent.Bits() && parent.Contains(p.Addr()) {
				return p, nil
			}
		}
	}
	return netip.Prefix{}, errors.New("an explicit private agent network is required")
}

func CA(path string) (*x509.CertPool, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, errors.New("cannot read CA file")
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(b) {
		return nil, errors.New("invalid CA file")
	}
	return roots, nil
}

// ReadSecret accepts Linux service credentials mounted as owner-only regular files.
func ReadSecret(path string) ([]byte, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, errors.New("cannot open credential file")
	}
	defer file.Close()
	st, err := file.Stat()
	if err != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 {
		return nil, errors.New("credential file must be private and regular")
	}
	b, err := io.ReadAll(io.LimitReader(file, 65537))
	if err != nil || len(b) > 65536 || len(b) == 0 {
		return nil, errors.New("invalid credential length")
	}
	return b, nil
}

func Certificate(certPath, keyPath string) (tls.Certificate, error) {
	key, err := ReadSecret(keyPath)
	if err != nil {
		return tls.Certificate{}, err
	}
	defer clear(key)
	cert, err := os.ReadFile(certPath)
	if err != nil {
		return tls.Certificate{}, errors.New("cannot read certificate")
	}
	return tls.X509KeyPair(cert, key)
}

func Password(path string) (string, error) {
	raw, err := ReadSecret(path)
	if err != nil {
		return "", err
	}
	defer clear(raw)
	pw := strings.TrimSuffix(string(raw), "\n")
	if len(pw) == 0 || strings.ContainsAny(pw, "\x00\r\n") {
		return "", errors.New("expected single-line database credential")
	}
	return pw, nil
}
