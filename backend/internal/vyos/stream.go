package vyos

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// The start of a successful answer of VyOS, up to the text of the output.
var outputStartPattern = regexp.MustCompile(`^\s*\{\s*"success"\s*:\s*true\s*,\s*"data"\s*:\s*"`)

// showStream is Show for output that is too big to hold several times over,
// such as the routing table of a router with a full BGP table. VyOS sends the
// output as one JSON string, and handle reads it from a stream instead. It has
// to read all of it, or the answer counts as cut off. httpClient decides how
// long it may take. Other answers, such as
// an error, come as they do with Show.
func (c *Client) showStream(ctx context.Context, httpClient *http.Client, path []string, handle func(io.Reader) error) error {
	req, err := c.newRequest(ctx, "/show", pathOp{Op: "show", Path: path})
	if err != nil {
		return err
	}
	streamed := false
	stream := func(httpClient *http.Client, req *http.Request, endpoint string) ([]byte, int, error) {
		resp, err := httpClient.Do(req)
		if err != nil {
			return nil, 0, fmt.Errorf("vyos: calling %s: %w", endpoint, err)
		}
		defer func() { _ = resp.Body.Close() }()

		limited := &io.LimitedReader{R: resp.Body, N: maxResponseBodyBytes + 1}
		body := bufio.NewReader(limited)
		head, _ := body.Peek(256)
		start := outputStartPattern.Find(head)
		if resp.StatusCode != http.StatusOK || start == nil {
			respBody, err := readBody(body, endpoint)
			return respBody, resp.StatusCode, err
		}
		_, _ = body.Discard(len(start))
		text := &jsonStringReader{r: body}
		err = handle(text)
		if err == nil {
			// The end of the string shows that the answer wasn't cut off.
			_, err = io.Copy(io.Discard, text)
		}
		if err != nil {
			if limited.N <= 0 {
				err = fmt.Errorf("vyos: response from %s exceeded %d bytes, aborting read", endpoint, maxResponseBodyBytes)
			}
			return nil, 0, err
		}
		streamed = true
		return nil, resp.StatusCode, nil
	}
	respBody, statusCode, err := c.sendReadWith(stream, httpClient, req, "/show")
	if err != nil {
		return err
	}
	if streamed {
		return nil
	}
	var text string
	if err := decodeEnvelope(respBody, statusCode, &text); err != nil {
		return err
	}
	return handle(strings.NewReader(text))
}

// jsonStringReader reads the text of a JSON string, up to its closing quote,
// unescaped, as the reader of the text inside.
type jsonStringReader struct {
	r *bufio.Reader
	// rest is what of a character didn't fit in the last buffer.
	rest []byte
	done bool
}

func (s *jsonStringReader) Read(p []byte) (int, error) {
	n := 0
	for n < len(p) {
		if len(s.rest) > 0 {
			c := copy(p[n:], s.rest)
			s.rest = s.rest[c:]
			n += c
			continue
		}
		if s.done {
			break
		}
		b, err := s.r.ReadByte()
		if err != nil {
			return n, cutOff(err)
		}
		switch b {
		case '"':
			s.done = true
		case '\\':
			r, err := s.escaped()
			if err != nil {
				return n, err
			}
			s.rest = utf8.AppendRune(s.rest[:0], r)
		default:
			p[n] = b
			n++
		}
	}
	if n == 0 && s.done && len(p) > 0 {
		return 0, io.EOF
	}
	return n, nil
}

// escaped reads what follows a backslash.
func (s *jsonStringReader) escaped() (rune, error) {
	b, err := s.r.ReadByte()
	if err != nil {
		return 0, cutOff(err)
	}
	switch b {
	case '"', '\\', '/':
		return rune(b), nil
	case 'b':
		return '\b', nil
	case 'f':
		return '\f', nil
	case 'n':
		return '\n', nil
	case 'r':
		return '\r', nil
	case 't':
		return '\t', nil
	case 'u':
		r, err := s.hex4()
		if err != nil || !utf16.IsSurrogate(r) {
			return r, err
		}
		// Characters beyond the first plane are a pair.
		if next, _ := s.r.Peek(2); string(next) != `\u` {
			return utf8.RuneError, nil
		}
		_, _ = s.r.Discard(2)
		low, err := s.hex4()
		if err != nil {
			return 0, err
		}
		return utf16.DecodeRune(r, low), nil
	}
	return 0, fmt.Errorf("vyos: invalid escape \\%c in the response", b)
}

func (s *jsonStringReader) hex4() (rune, error) {
	var r rune
	for range 4 {
		b, err := s.r.ReadByte()
		if err != nil {
			return 0, cutOff(err)
		}
		switch {
		case b >= '0' && b <= '9':
			b -= '0'
		case b >= 'a' && b <= 'f':
			b = b - 'a' + 10
		case b >= 'A' && b <= 'F':
			b = b - 'A' + 10
		default:
			return 0, fmt.Errorf("vyos: invalid escape \\u in the response")
		}
		r = r<<4 | rune(b)
	}
	return r, nil
}

// cutOff is the error for an answer that ends before the string does.
func cutOff(err error) error {
	if errors.Is(err, io.EOF) {
		return io.ErrUnexpectedEOF
	}
	return err
}
