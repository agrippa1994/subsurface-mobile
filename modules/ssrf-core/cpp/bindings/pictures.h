// AI-generated (Claude)
// The photos and videos linked to dives.
#pragma once
#include "edit-step.h"
#include "marshal.h"
#include "core/dive.h"

namespace ssrf {
void merge_pictures(struct dive &merged, const std::vector<struct dive *> &dives);
json local_photo_links();
json promote_photo_links(const json &args, edit_step &step);
picture_table patched_pictures(const struct dive &d, const json &media);
}
