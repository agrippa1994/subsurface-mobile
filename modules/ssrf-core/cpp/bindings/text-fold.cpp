// AI-generated (Claude)
#include "text-fold.h"

#include "ssrf-qstring.h"

namespace ssrf {

namespace {

std::u32string folded(const std::string &text)
{
	std::u32string out;
	out.reserve(text.size());
	for (size_t at = 0; at < text.size();)
		out += static_cast<char32_t>(ssrf_qstring::fold_case(ssrf_qstring::next_code_point(text, at)));
	return out;
}

} // namespace

bool contains_ignoring_case(const std::string &haystack, const std::string &needle)
{
	return needle.empty() || folded(haystack).find(folded(needle)) != std::u32string::npos;
}

} // namespace ssrf
