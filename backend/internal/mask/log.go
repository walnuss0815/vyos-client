package mask

import "regexp"

// A name and its text value in the way Python prints a dictionary. The end
// of a value can be missing, because long log lines are cut.
var dictEntryPattern = regexp.MustCompile(`(['"])([\w-]+)['"]: ?(?:'((?:[^'\\\n]|\\.)*)(?:'|$|\n)|"((?:[^"\\\n]|\\.)*)(?:"|$|\n))`)

// RedactLog masks secrets in the text of a log. Some scripts of VyOS write
// their whole configuration into it, including passwords, for example the
// one for VRRP: {'authentication': {'password': 'x', ...}}.
func RedactLog(text string) string {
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
