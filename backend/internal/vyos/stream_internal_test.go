package vyos

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"testing"
	"testing/iotest"
)

func TestJSONStringReader(t *testing.T) {
	for _, want := range []string{
		"", "plain", "say \"hi\"", `back\slash and /slash`, "tab\there\nnew\r\x01\x1f", "<a href='x'>&</a>",
		"é ü € 日本語", "emoji 😀 in the middle", strings.Repeat("a long line, with é and 😀\n", 1000),
	} {
		quoted, err := json.Marshal(want)
		if err != nil {
			t.Fatal(err)
		}
		// What follows the closing quote isn't part of the text.
		answer := string(quoted[1:]) + `, "error": null}`
		for name, read := range map[string]func(io.Reader) ([]byte, error){
			"all": io.ReadAll,
			"one byte at a time": func(r io.Reader) ([]byte, error) {
				var got []byte
				buf := make([]byte, 1)
				for {
					n, err := r.Read(buf)
					got = append(got, buf[:n]...)
					if errors.Is(err, io.EOF) {
						return got, nil
					}
					if err != nil {
						return got, err
					}
				}
			},
		} {
			// Also when the answer arrives in pieces, even in the middle of an escape.
			text := &jsonStringReader{r: bufio.NewReaderSize(iotest.OneByteReader(strings.NewReader(answer)), 16)}
			got, err := read(text)
			if err != nil || string(got) != want {
				t.Errorf("%s: %q = %q, %v", name, want, got, err)
			}
		}
	}
}

// Python's json.dumps escapes everything beyond ASCII.
func TestJSONStringReader_EscapedUnicode(t *testing.T) {
	got, err := io.ReadAll(&jsonStringReader{r: bufio.NewReader(strings.NewReader(`caf\u00e9 \ud83d\ude00 \u20AC \ud83dx\/"`))})
	if want := "café 😀 € \ufffdx/"; err != nil || string(got) != want {
		t.Errorf("got %q, %v, want %q", got, err, want)
	}
}

func TestJSONStringReader_CutOffAnswer(t *testing.T) {
	for _, answer := range []string{`abc`, `abc\`, `abc\u00`, `abc\ud83d`, `abc\ud83d\ude`} {
		got, err := io.ReadAll(&jsonStringReader{r: bufio.NewReader(strings.NewReader(answer))})
		if !errors.Is(err, io.ErrUnexpectedEOF) {
			t.Errorf("%q = %q, %v, want %v", answer, got, err, io.ErrUnexpectedEOF)
		}
	}
	if got, err := io.ReadAll(&jsonStringReader{r: bufio.NewReader(strings.NewReader(`a\x"`))}); err == nil {
		t.Errorf("an invalid escape = %q, want an error", got)
	}
}
