package vyos

import (
	"bytes"
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

var (
	pythonNumberPattern = regexp.MustCompile(`^-?[0-9][0-9.eE+-]*`)

	pythonWords = map[string]string{"True": "true", "False": "false", "None": "null"}
	// \x, \u and \U are followed by this many hexadecimal digits.
	pythonCodeLengths = map[byte]int{'x': 2, 'u': 4, 'U': 8}
)

// pythonToJSON translates a printed Python dict or list. It only knows what
// has a counterpart in JSON, and only looks at one part after the other:
// whether they make sense together is up to the JSON parser.
func pythonToJSON(text string) ([]byte, bool) {
	var out bytes.Buffer
next:
	for text != "" {
		switch text[0] {
		case ' ', '\n', '\t', '\r', '{', '}', '[', ']', ':', ',':
			out.WriteByte(text[0])
			text = text[1:]
			continue
		case '\'', '"':
			value, rest, ok := cutPythonString(text)
			if !ok {
				return nil, false
			}
			encoded, err := json.Marshal(value)
			if err != nil {
				return nil, false
			}
			out.Write(encoded)
			text = rest
			continue
		}
		if number := pythonNumberPattern.FindString(text); number != "" {
			out.WriteString(number)
			text = text[len(number):]
			continue
		}
		for word, translated := range pythonWords {
			if rest, ok := strings.CutPrefix(text, word); ok {
				out.WriteString(translated)
				text = rest
				continue next
			}
		}
		return nil, false
	}
	return out.Bytes(), true
}

// cutPythonString reads the string that text starts with, in the form that
// Python prints: in single quotes, or in double ones if it contains a single.
func cutPythonString(text string) (value, rest string, ok bool) {
	var b strings.Builder
	quote := text[0]
	for i := 1; i < len(text); i++ {
		switch text[i] {
		case quote:
			return b.String(), text[i+1:], true
		case '\n':
			return "", "", false
		case '\\':
			i++
			if i == len(text) {
				return "", "", false
			}
			switch char := text[i]; char {
			case '\\', '\'', '"':
				b.WriteByte(char)
			case 'n':
				b.WriteByte('\n')
			case 'r':
				b.WriteByte('\r')
			case 't':
				b.WriteByte('\t')
			default:
				length := pythonCodeLengths[char]
				if length == 0 || i+length >= len(text) {
					return "", "", false
				}
				code, err := strconv.ParseUint(text[i+1:i+1+length], 16, 32)
				if err != nil || code > utf8.MaxRune {
					return "", "", false
				}
				b.WriteRune(rune(code))
				i += length
			}
		default:
			b.WriteByte(text[i])
		}
	}
	return "", "", false
}
