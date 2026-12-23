// AI-generated (Claude)
// Puts a value back whatever way the call ends: the core keeps in globals what the app
// decides for one call.
#pragma once

#include <utility>

namespace ssrf {

template <typename T> class restored {
public:
	explicit restored(T &value) : value_(value), saved_(value) {}
	~restored() { value_ = std::move(saved_); }
	restored(const restored &) = delete;
	restored &operator=(const restored &) = delete;

private:
	T &value_;
	T saved_;
};

} // namespace ssrf
