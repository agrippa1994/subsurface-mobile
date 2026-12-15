// AI-generated (Claude)
#include "pictures.h"
#include "api-errors.h"
#include "core/divelog.h"
#include <algorithm>
#include <optional>
#include <set>
#include <string_view>

namespace ssrf {
// Match parsePhotoURI. Preserve unknown records on disk, but never create
// or modify a link the gallery cannot decode.
static bool valid_photo(std::string_view uri, std::string_view kind = {})
{
	constexpr std::string_view prefix = "ssrf-photos://v1/";
	if (!uri.starts_with(prefix)) return false;
	uri.remove_prefix(prefix.size());
	auto slash = uri.find('/');
	auto type = uri.substr(0, slash);
	if (slash == uri.npos || (type != "cloud" && type != "local") ||
	    (!kind.empty() && type != kind)) return false;
	uri.remove_prefix(slash + 1);
	std::string decoded;
	constexpr std::string_view hex = "0123456789abcdefABCDEF";
	for (size_t i = 0; i < uri.size(); ++i) {
		if (uri[i] == '%') {
			if (i + 2 >= uri.size() || hex.find(uri[i+1]) == hex.npos || hex.find(uri[i+2]) == hex.npos)
				return false;
			auto byte = std::stoi(std::string(uri.substr(i+1, 2)), nullptr, 16);
			if (!byte) return false;
			decoded += static_cast<char>(byte);
			i += 2;
		} else {
			if (std::string_view("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~").find(uri[i]) == uri.npos)
				return false;
			decoded += uri[i];
		}
	}
	if (decoded.empty()) return false;
	// JSON's strict encoder rejects malformed UTF-8 just like decodeURIComponent.
	try { (void)json(decoded).dump(); } catch (const json::type_error &) { return false; }
	return true;
}

void merge_pictures(struct dive &merged, const std::vector<struct dive *> &dives)
{
	// Upstream keeps only one picture table. Preserve capture times relative
	// to the new start, including desktop paths and unknown URI versions.
	merged.pictures.clear();
	for (const auto *source : dives) {
		for (auto pic : source->pictures) {
			if (get_picture_idx(merged.pictures, pic.filename) >= 0)
				continue;
			auto offset = source->when - merged.when + pic.offset.seconds;
			if (offset < -INT_MAX || offset > INT_MAX)
				throw api_error("Picture offset out of range");
			pic.offset.seconds = static_cast<int>(offset);
			add_picture(merged.pictures, std::move(pic));
		}
	}
}

// Scan only the picture tables. No dive profiles or filenames unrelated
// to this library need to cross JSI for a foreground retry.
json local_photo_links()
{
	std::set<std::string> links;
	for (const auto &d : divelog.dives)
		for (const auto &pic : d->pictures)
			if (pic.filename.starts_with("ssrf-photos://v1/local/"))
				links.insert(pic.filename);
	return links;
}

json promote_photo_links(const json &args)
{
	const auto &links = args.at("links");
	if (!links.is_object())
		throw api_error("Expected Photos mappings");
	for (const auto &[from, to] : links.items()) {
		auto name = to.get<std::string>();
		if (!valid_photo(from, "local") || !valid_photo(name, "cloud"))
			throw api_error("Invalid Photos mapping");
	}

	// PhotoKit answers asynchronously. Change only links still present,
	// keeping their current offsets and GPS even if the dive was edited.
	int changed = 0;
	for (auto &d : divelog.dives) {
		bool reorder = false;
		for (auto &pic : d->pictures) {
			auto it = links.find(pic.filename);
			if (it == links.end())
				continue;
			const auto &name = it->get_ref<const std::string &>();
			if (get_picture_idx(d->pictures, name) >= 0)
				continue; // Two timings for one asset cannot be combined safely.
			pic.filename = name;
			reorder = true;
			++changed;
		}
		if (reorder)
			std::sort(d->pictures.begin(), d->pictures.end());
	}
	return changed;
}

picture_table patched_pictures(const struct dive &d, const json &media)
{
	auto pictures = d.pictures;
	std::optional<picture> removed;
	if (media.contains("remove")) {
		auto name = media.at("remove").get<std::string>();
		int index = get_picture_idx(pictures, name);
		if (!valid_photo(name) || index < 0)
			throw api_error("Unknown Photos link");
		removed = pictures[index];
		pictures.erase(pictures.begin() + index);
	}
	if (!media.contains("add") || !media.at("add").is_array())
		throw api_error("Expected Photos links");
	for (const auto &item : media.at("add")) {
		picture pic{};
		pic.filename = item.at("filename").get<std::string>();
		if (!item.contains("offsetSec") || !item.at("offsetSec").is_number_integer())
			throw api_error("Expected whole seconds");
		auto offset = item.at("offsetSec").get<int64_t>();
		if (!valid_photo(pic.filename) ||
		    offset < -INT_MAX || offset > INT_MAX || get_picture_idx(pictures, pic.filename) >= 0)
			throw api_error("Invalid or duplicate Photos link");
		if (removed && removed->filename == pic.filename)
			pic.location = removed->location;
		pic.offset.seconds = static_cast<int>(offset);
		add_picture(pictures, std::move(pic));
	}
	return pictures;
}

// Stage every affected table before committing any changes. The history
// wrapper captures one undo step for the entire reviewed selection.
json link_dive_media(const json &args, struct dive &(*require_dive)(int))
{
	const auto &groups = args.at("groups");
	if (!groups.is_array())
		throw api_error("Expected dive groups");
	std::vector<std::pair<struct dive *, picture_table>> staged;
	std::set<int> ids;
	std::set<std::string> filenames;
	for (const auto &d : divelog.dives)
		for (const auto &pic : d->pictures)
			filenames.insert(pic.filename);
	for (const auto &group : groups) {
		int id = static_cast<int>(group.at("id").get<int>());
		if (!ids.insert(id).second || group.contains("remove"))
			throw api_error("Invalid dive group");
		auto &d = require_dive(id);
		for (const auto &item : group.at("add"))
			if (!filenames.insert(item.at("filename").get<std::string>()).second)
				throw api_error("Media already linked");
		staged.emplace_back(&d, patched_pictures(d, group));
	}
	for (auto &[d, pictures] : staged)
		d->pictures.swap(pictures);
	return staged.size();
}

} // namespace ssrf
