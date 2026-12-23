// AI-generated (Claude)
#include "text-fold.h"

#include <cctype>
#include <cstdint>

namespace ssrf {

namespace {

// The small letter of a capital, for the alphabets a dive log is likely to be written in:
// Latin with its accents, Greek and Cyrillic. The C library folds beyond ASCII only in the
// locale of the process, and Qt's tables, which the desktop uses, are not in this build.
uint32_t small_letter(uint32_t c)
{
	if (c < 0x80)
		return static_cast<uint32_t>(tolower(static_cast<int>(c)));
	if (c >= 0xc0 && c <= 0xde && c != 0xd7) // Latin-1
		return c + 0x20;
	if (c == 0x178)
		return 0xff;
	// Latin Extended-A: pairs, whose capital is even, or odd in two stretches.
	if ((c >= 0x139 && c <= 0x148) || (c >= 0x179 && c <= 0x17e))
		return c % 2 ? c + 1 : c;
	if (c >= 0x100 && c <= 0x177 && c != 0x130 && c != 0x131 && c != 0x138 && c != 0x149)
		return c | 1;
	// Greek: the accented vowels stand apart, and a sigma that ends a word is still one.
	switch (c) {
	case 0x386:
		return 0x3ac;
	case 0x388:
	case 0x389:
	case 0x38a:
		return c + 0x25;
	case 0x38c:
		return 0x3cc;
	case 0x38e:
	case 0x38f:
		return c + 0x3f;
	case 0x3c2:
		return 0x3c3;
	}
	if (c >= 0x391 && c <= 0x3ab)
		return c + 0x20;
	if (c >= 0x410 && c <= 0x42f) // Cyrillic
		return c + 0x20;
	if (c >= 0x400 && c <= 0x40f)
		return c + 0x50;
	if ((c >= 0x48a && c <= 0x4bf) || (c >= 0x4d0 && c <= 0x52f))
		return c | 1;
	return c;
}

void append_utf8(std::string &out, uint32_t c)
{
	if (c < 0x80) {
		out += static_cast<char>(c);
	} else {
		out += static_cast<char>(0xc0 | (c >> 6));
		out += static_cast<char>(0x80 | (c & 0x3f));
	}
}

// The letters above are one or two bytes long in UTF-8, so nothing longer needs decoding.
std::string folded(const std::string &text)
{
	std::string out;
	out.reserve(text.size());
	for (size_t i = 0; i < text.size(); ++i) {
		const auto byte = static_cast<unsigned char>(text[i]);
		const bool pair = (byte & 0xe0) == 0xc0 && i + 1 < text.size() &&
				  (static_cast<unsigned char>(text[i + 1]) & 0xc0) == 0x80;
		if (pair) {
			const auto next = static_cast<unsigned char>(text[++i]);
			append_utf8(out, small_letter((byte & 0x1fu) << 6 | (next & 0x3fu)));
		} else if (byte < 0x80) {
			append_utf8(out, small_letter(byte));
		} else {
			out += text[i];
		}
	}
	return out;
}

} // namespace

bool contains_ignoring_case(const std::string &haystack, const std::string &needle)
{
	return needle.empty() || folded(haystack).find(folded(needle)) != std::string::npos;
}

} // namespace ssrf
