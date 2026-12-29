package mask

import "regexp"

// A name and its text value, or list of them, in the way Python prints a
// dictionary. A list of dictionaries is left out, so that the names in it are
// found. The end of a value can be missing, because long log lines are cut.
var dictEntryPattern = regexp.MustCompile(`(['"])([\w-]+)['"]: ?(?:'((?:[^'\\\n]|\\.)*)(?:'|$|\n)|"((?:[^"\\\n]|\\.)*)(?:"|$|\n)|` +
	`\[((?:[^\]'"\n{]|'(?:[^'\\\n]|\\.?)*'?|"(?:[^"\\\n]|\\.?)*"?)*))`)

// A URL with a user name or password. A user name alone can be a token.
var urlLoginPattern = regexp.MustCompile(`([A-Za-z][A-Za-z0-9+.-]*://)[^\s/'"]+@`)

// RedactLog masks secrets in the text of a log. Some scripts of VyOS write
// their whole configuration into it, including passwords, for example the
// one for VRRP: {'authentication': {'password': 'x', ...}}. So does the
// commit archive with the logins in its URLs, also in the answer to a commit.
func RedactLog(text string) string {
	text = urlLoginPattern.ReplaceAllString(text, "${1}"+MaskPlaceholder+"@")
	var out []byte
	end := 0
	for _, m := range dictEntryPattern.FindAllStringSubmatchIndex(text, -1) {
		if !IsSensitiveLeaf(text[m[4]:m[5]]) {
			continue
		}
		start, stop := m[6], m[7]
		if start < 0 {
			start, stop = m[8], m[9]
		}
		if start < 0 {
			start, stop = m[10], m[11]
		}
		if start == stop {
			continue
		}
		out = append(append(out, text[end:start]...), MaskPlaceholder...)
		end = stop
	}
	if end == 0 {
		return text
	}
	return string(append(out, text[end:]...))
}
