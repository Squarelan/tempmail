package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/http"
	"net/mail"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/text/encoding"
	"golang.org/x/text/encoding/charmap"
	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/encoding/traditionalchinese"
	"golang.org/x/text/transform"
)

const (
	maxSenderRunes = 320
	maxSubjectRune = 998
	maxBodyRunes   = 5 * 1024 * 1024
	maxRawRunes    = 10 * 1024 * 1024
	maxMessageSize = 12 * 1024 * 1024
)

type deliverPayload struct {
	Recipient string `json:"recipient"`
	Sender    string `json:"sender"`
	Subject   string `json:"subject"`
	BodyText  string `json:"body_text"`
	BodyHTML  string `json:"body_html"`
	Raw       string `json:"raw"`
}

type lmtpServer struct {
	socketPath    string
	apiURL        string
	internalToken string
	httpClient    *http.Client
}

func main() {
	socketPath := getEnv("LMTP_SOCKET", "/var/spool/postfix/private/mailreceiver")
	apiURL := strings.TrimRight(getEnv("API_URL", "http://api:8080"), "/")
	internalToken := strings.TrimSpace(os.Getenv("INTERNAL_API_SECRET"))

	if err := os.MkdirAll(filepath.Dir(socketPath), 0755); err != nil {
		log.Fatalf("create socket dir: %v", err)
	}
	_ = os.Remove(socketPath)

	ln, err := net.Listen("unix", socketPath)
	if err != nil {
		log.Fatalf("listen unix %s: %v", socketPath, err)
	}
	defer ln.Close()

	// 允许 Postfix 进程用户（postfix）连接 Unix LMTP Socket
	if err := os.Chmod(socketPath, 0666); err != nil {
		log.Fatalf("chmod socket: %v", err)
	}

	srv := &lmtpServer{
		socketPath:    socketPath,
		apiURL:        apiURL,
		internalToken: internalToken,
		httpClient: &http.Client{
			Timeout: 25 * time.Second,
			Transport: &http.Transport{
				MaxIdleConns:        128,
				MaxIdleConnsPerHost: 128,
				IdleConnTimeout:     90 * time.Second,
			},
		},
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		<-ctx.Done()
		_ = ln.Close()
	}()

	log.Printf("mail-receiver-lmtpd listening on unix:%s -> %s", socketPath, apiURL)
	for {
		conn, err := ln.Accept()
		if err != nil {
			if ctx.Err() != nil {
				log.Println("mail-receiver-lmtpd shutting down")
				return
			}
			log.Printf("accept error: %v", err)
			continue
		}
		go srv.handleConn(ctx, conn)
	}
}

func (s *lmtpServer) handleConn(ctx context.Context, conn net.Conn) {
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(2 * time.Minute))

	rw := bufio.NewReadWriter(bufio.NewReaderSize(conn, 64*1024), bufio.NewWriter(conn))
	writeLine := func(line string) error {
		if _, err := rw.WriteString(line + "\r\n"); err != nil {
			return err
		}
		return rw.Flush()
	}

	if err := writeLine("220 tempmail.local LMTP ready"); err != nil {
		return
	}

	var mailFrom string
	var recipients []string

	for {
		line, err := rw.ReadString('\n')
		if err != nil {
			return
		}
		_ = conn.SetDeadline(time.Now().Add(2 * time.Minute))
		cmdLine := strings.TrimRight(line, "\r\n")
		upper := strings.ToUpper(cmdLine)

		switch {
		case strings.HasPrefix(upper, "LHLO"):
			_ = writeLine("250-tempmail.local")
			_ = writeLine("250-PIPELINING")
			_ = writeLine("250-ENHANCEDSTATUSCODES")
			_ = writeLine("250-8BITMIME")
			_ = writeLine(fmt.Sprintf("250 SIZE %d", maxMessageSize))

		case strings.HasPrefix(upper, "RSET"):
			mailFrom = ""
			recipients = nil
			_ = writeLine("250 2.0.0 OK")

		case strings.HasPrefix(upper, "NOOP"):
			_ = writeLine("250 2.0.0 OK")

		case strings.HasPrefix(upper, "QUIT"):
			_ = writeLine("221 2.0.0 Bye")
			return

		case strings.HasPrefix(upper, "MAIL FROM:"):
			mailFrom = extractAddr(cmdLine[len("MAIL FROM:"):])
			recipients = nil
			_ = writeLine("250 2.1.0 OK")

		case strings.HasPrefix(upper, "RCPT TO:"):
			addr := extractAddr(cmdLine[len("RCPT TO:"):])
			if addr == "" {
				_ = writeLine("501 5.1.3 Bad recipient address syntax")
				continue
			}
			recipients = append(recipients, addr)
			_ = writeLine("250 2.1.5 OK")

		case upper == "DATA":
			if len(recipients) == 0 {
				_ = writeLine("503 5.5.1 Need RCPT TO before DATA")
				continue
			}
			if err := writeLine("354 Start mail input; end with <CRLF>.<CRLF>"); err != nil {
				return
			}
			rawData, tooLarge, readErr := readDotData(rw.Reader, maxMessageSize)
			if readErr != nil {
				return
			}
			if tooLarge {
				for range recipients {
					_ = writeLine("552 5.3.4 Message size exceeds fixed limit")
				}
				mailFrom = ""
				recipients = nil
				continue
			}

			parsed := parseRawEmail(rawData, mailFrom)
			// LMTP 规范：DATA 结束后对每个 RCPT TO 逐一返回投递状态
			for _, rcpt := range recipients {
				code, msg := s.deliverOne(ctx, rcpt, parsed)
				_ = writeLine(fmt.Sprintf("%d %s", code, msg))
			}
			mailFrom = ""
			recipients = nil

		default:
			_ = writeLine("502 5.5.2 Command not implemented")
		}
	}
}

func (s *lmtpServer) deliverOne(ctx context.Context, recipient string, base deliverPayload) (int, string) {
	payload := base
	payload.Recipient = strings.ToLower(strings.TrimSpace(recipient))

	body, err := json.Marshal(payload)
	if err != nil {
		return 250, "2.0.0 Discarded unencodable payload"
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.apiURL+"/internal/deliver", bytes.NewReader(body))
	if err != nil {
		return 451, "4.3.0 Failed to build request"
	}
	req.Header.Set("Content-Type", "application/json")
	if s.internalToken != "" {
		req.Header.Set("X-Internal-Token", s.internalToken)
	}

	resp, err := s.httpClient.Do(req)
	if err != nil {
		log.Printf("deliver transient error for %s: %v", recipient, err)
		return 451, "4.3.0 Temporary delivery error"
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return 250, "2.0.0 Delivered"
	}
	if resp.StatusCode >= 400 && resp.StatusCode < 500 && resp.StatusCode != http.StatusTooManyRequests {
		log.Printf("deliver permanent %d for %s, discarding", resp.StatusCode, recipient)
		return 250, "2.0.0 Discarded"
	}
	log.Printf("deliver upstream %d for %s, tempfail", resp.StatusCode, recipient)
	return 451, "4.3.0 Upstream temporary failure"
}

func readDotData(r *bufio.Reader, limit int) ([]byte, bool, error) {
	var buf bytes.Buffer
	tooLarge := false
	for {
		line, err := r.ReadBytes('\n')
		if err != nil {
			return nil, false, err
		}
		trimmed := bytes.TrimSuffix(bytes.TrimSuffix(line, []byte("\n")), []byte("\r"))
		if bytes.Equal(trimmed, []byte(".")) {
			return buf.Bytes(), tooLarge, nil
		}
		// RFC 5321 dot-unstuffing
		if bytes.HasPrefix(line, []byte("..")) {
			line = line[1:]
		}
		if !tooLarge {
			if buf.Len()+len(line) > limit {
				tooLarge = true
			} else {
				buf.Write(line)
			}
		}
	}
}

func extractAddr(raw string) string {
	s := strings.TrimSpace(raw)
	if idx := strings.IndexByte(s, '<'); idx >= 0 {
		if end := strings.IndexByte(s[idx+1:], '>'); end >= 0 {
			return strings.TrimSpace(s[idx+1 : idx+1+end])
		}
	}
	fields := strings.Fields(s)
	if len(fields) == 0 {
		return ""
	}
	return strings.Trim(fields[0], "<>")
}

// ==================== 完整 MIME + 多字符集（GBK/GB18030/Big5/RFC2047）解析 ====================

func parseRawEmail(raw []byte, envelopeFrom string) deliverPayload {
	rawClean := truncateRunes(string(bytes.ToValidUTF8(raw, []byte("\uFFFD"))), maxRawRunes)

	msg, err := mail.ReadMessage(bytes.NewReader(raw))
	if err != nil {
		return deliverPayload{
			Sender:   truncateRunes(envelopeFrom, maxSenderRunes),
			Subject:  "(Raw Email)",
			BodyText: truncateRunes(rawClean, maxBodyRunes),
			Raw:      rawClean,
		}
	}

	sender := decodeRFC2047(msg.Header.Get("From"))
	if sender == "" {
		sender = envelopeFrom
	}
	subject := decodeRFC2047(msg.Header.Get("Subject"))

	var bodyText, bodyHTML string
	extractParts(msg.Header.Get("Content-Type"), msg.Header.Get("Content-Transfer-Encoding"), msg.Body, &bodyText, &bodyHTML, 0)

	return deliverPayload{
		Sender:   truncateRunes(sender, maxSenderRunes),
		Subject:  truncateRunes(subject, maxSubjectRune),
		BodyText: truncateRunes(bodyText, maxBodyRunes),
		BodyHTML: truncateRunes(bodyHTML, maxBodyRunes),
		Raw:      rawClean,
	}
}

func extractParts(contentType, transferEncoding string, body io.Reader, bodyText, bodyHTML *string, depth int) {
	if depth > 8 {
		return
	}
	mediaType, params, err := mime.ParseMediaType(contentType)
	if err != nil {
		mediaType = "text/plain"
		params = map[string]string{"charset": "utf-8"}
	}
	mediaType = strings.ToLower(mediaType)

	if strings.HasPrefix(mediaType, "multipart/") {
		boundary := params["boundary"]
		if boundary == "" {
			return
		}
		mr := multipart.NewReader(body, boundary)
		for {
			part, err := mr.NextPart()
			if errors.Is(err, io.EOF) || err != nil {
				break
			}
			disp := strings.ToLower(part.Header.Get("Content-Disposition"))
			if strings.HasPrefix(disp, "attachment") {
				_ = part.Close()
				continue
			}
			extractParts(
				part.Header.Get("Content-Type"),
				part.Header.Get("Content-Transfer-Encoding"),
				part,
				bodyText,
				bodyHTML,
				depth+1,
			)
			_ = part.Close()
		}
		return
	}

	if mediaType != "text/plain" && mediaType != "text/html" {
		return
	}

	rawPart, err := io.ReadAll(io.LimitReader(body, maxMessageSize))
	if err != nil {
		return
	}
	decoded := decodeTransferEncoding(rawPart, transferEncoding)
	text := decodeCharset(decoded, params["charset"])

	if mediaType == "text/plain" && *bodyText == "" {
		*bodyText = text
	} else if mediaType == "text/html" && *bodyHTML == "" {
		*bodyHTML = text
	}
}

func decodeTransferEncoding(data []byte, enc string) []byte {
	switch strings.ToLower(strings.TrimSpace(enc)) {
	case "base64":
		cleaned := bytes.Map(func(r rune) rune {
			if r == '\r' || r == '\n' || r == ' ' || r == '\t' {
				return -1
			}
			return r
		}, data)
		if out, err := base64.StdEncoding.DecodeString(string(cleaned)); err == nil {
			return out
		}
		if out, err := base64.RawStdEncoding.DecodeString(strings.TrimRight(string(cleaned), "=")); err == nil {
			return out
		}
	case "quoted-printable":
		if out, err := io.ReadAll(quotedprintable.NewReader(bytes.NewReader(data))); err == nil {
			return out
		}
	}
	return data
}

func lookupCharsetEncoding(name string) encoding.Encoding {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "gbk", "gb2312", "cp936", "x-gbk":
		return simplifiedchinese.GBK
	case "gb18030":
		return simplifiedchinese.GB18030
	case "hz-gb-2312":
		return simplifiedchinese.HZGB2312
	case "big5", "big5-hkscs", "cp950":
		return traditionalchinese.Big5
	case "iso-8859-1", "latin1", "latin-1":
		return charmap.ISO8859_1
	case "windows-1252", "cp1252":
		return charmap.Windows1252
	default:
		return nil
	}
}

func decodeCharset(data []byte, charset string) string {
	if enc := lookupCharsetEncoding(charset); enc != nil {
		if out, _, err := transform.Bytes(enc.NewDecoder(), data); err == nil {
			return string(bytes.ToValidUTF8(out, []byte("\uFFFD")))
		}
	}
	return string(bytes.ToValidUTF8(data, []byte("\uFFFD")))
}

func decodeRFC2047(value string) string {
	if strings.TrimSpace(value) == "" {
		return ""
	}
	dec := mime.WordDecoder{
		CharsetReader: func(charset string, input io.Reader) (io.Reader, error) {
			if enc := lookupCharsetEncoding(charset); enc != nil {
				return transform.NewReader(input, enc.NewDecoder()), nil
			}
			return input, nil
		},
	}
	out, err := dec.DecodeHeader(value)
	if err != nil {
		return strings.TrimSpace(value)
	}
	return strings.TrimSpace(out)
}

func truncateRunes(s string, max int) string {
	s = strings.ReplaceAll(s, "\x00", "")
	if len(s) <= max {
		return s
	}
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max])
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
