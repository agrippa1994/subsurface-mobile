// AI-generated (Claude)
#include "support.h"

#include <cstdarg>
#include <cstdio>

namespace dc {

void fail(const std::string &message)
{
	throw std::runtime_error(message);
}

std::string get_string(const json &args, const char *key)
{
	const auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return {};
	if (!it->is_string())
		fail(std::string("argument '") + key + "' must be a string");
	return it->get<std::string>();
}

std::string require_string(const json &args, const char *key)
{
	std::string value = get_string(args, key);
	if (value.empty())
		fail(std::string("missing required argument '") + key + "'");
	return value;
}

bool get_bool(const json &args, const char *key)
{
	const auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return false;
	if (!it->is_boolean())
		fail(std::string("argument '") + key + "' must be a boolean");
	return it->get<bool>();
}

std::string dump(const json &value)
{
	return value.dump(-1, ' ', false, json::error_handler_t::replace);
}

std::string format(const char *fmt, ...)
{
	va_list args;
	va_start(args, fmt);
	va_list again;
	va_copy(again, args);
	const int length = vsnprintf(nullptr, 0, fmt, args);
	va_end(args);
	std::string out(length > 0 ? length : 0, '\0');
	if (length > 0)
		vsnprintf(out.data(), out.size() + 1, fmt, again);
	va_end(again);
	return out;
}

std::string to_hex(const unsigned char *data, size_t size)
{
	static const char digits[] = "0123456789abcdef";
	std::string out;
	out.reserve(size * 2);
	for (size_t i = 0; i < size; i++) {
		out += digits[data[i] >> 4];
		out += digits[data[i] & 0xf];
	}
	return out;
}

std::vector<unsigned char> from_hex(const std::string &hex)
{
	const auto digit = [](char c) {
		if (c >= '0' && c <= '9')
			return c - '0';
		if (c >= 'a' && c <= 'f')
			return c - 'a' + 10;
		fail("not a string of hex digits");
	};
	if (hex.size() % 2)
		fail("not a string of hex digits");
	std::vector<unsigned char> out;
	out.reserve(hex.size() / 2);
	for (size_t i = 0; i < hex.size(); i += 2)
		out.push_back(static_cast<unsigned char>(digit(hex[i]) << 4 | digit(hex[i + 1])));
	return out;
}

const char *status_text(dc_status_t status)
{
	switch (status) {
	case DC_STATUS_SUCCESS:
		return "Success";
	case DC_STATUS_UNSUPPORTED:
		return "Unsupported operation";
	case DC_STATUS_INVALIDARGS:
		return "Invalid arguments";
	case DC_STATUS_NOMEMORY:
		return "Out of memory";
	case DC_STATUS_NODEVICE:
		return "No device found";
	case DC_STATUS_NOACCESS:
		return "Access denied";
	case DC_STATUS_IO:
		return "Input/output error";
	case DC_STATUS_TIMEOUT:
		return "Timeout";
	case DC_STATUS_PROTOCOL:
		return "Protocol error";
	case DC_STATUS_DATAFORMAT:
		return "Data format error";
	case DC_STATUS_CANCELLED:
		return "Cancelled";
	default:
		return "Unknown error";
	}
}

} // namespace dc
