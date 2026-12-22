#pragma once
#include "marshal.h"

namespace ssrf {
inline constexpr int64_t MIN_DIVE_WHEN = 1;
inline constexpr int64_t MAX_DIVE_WHEN = 1893456000; // 2030-01-01 UTC
json bulk_edit(const json &args);
}
