// AI-generated (Claude)
#pragma once
#include "marshal.h"
#include "core/dive.h"

namespace ssrf {
void merge_pictures(struct dive &merged, const std::vector<struct dive *> &dives);
json local_photo_links();
json promote_photo_links(const json &args);
picture_table patched_pictures(const struct dive &d, const json &media);
json link_dive_media(const json &args, struct dive &(*require_dive)(int));
}
