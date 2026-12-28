// AI-generated (Claude)
// A hash of a run of numbers, to tell whether they are still the same.
#pragma once

#include <cstdint>

namespace ssrf {

// FNV-1a, a value at a time instead of a byte, so the high half is mixed back in.
class fnv1a {
public:
	void add(uint64_t value)
	{
		state = (state ^ value) * 0x100000001b3;
		state ^= state >> 32;
	}
	uint64_t value() const { return state; }

private:
	uint64_t state = 0xcbf29ce484222325;
};

} // namespace ssrf
