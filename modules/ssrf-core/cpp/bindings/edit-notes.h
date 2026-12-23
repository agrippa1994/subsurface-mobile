// AI-generated (Claude)
// What the undo history has to know about each edit (see struct method in methods.h):
// which dives it touches, and the facts its undo is named by.
#pragma once

#include "methods.h"

namespace ssrf {

// `touches`
dive_set no_dive(const json &args);
dive_set the_dive(const json &args); // `id`
dive_set the_rows(const json &args); // `rows[].id`
dive_set the_listed_dives(const json &args); // `diveIds`
dive_set the_dives_of_the_site(const json &args); // `uuid`

// `tell`. Wording is src/models/logbook-history.ts's.
void tell_dive(json &description, const json &args);
void tell_rows(json &description, const json &args);
void tell_first_computer(json &description, const json &args);
void tell_merge(json &description, const json &args);
void tell_site(json &description, const json &args);
void tell_deleted_site(json &description, const json &args);
void tell_new_trip(json &description, const json &args);
void tell_trip_joined(json &description, const json &args);
void tell_trip_left(json &description, const json &args);
void tell_trip(json &description, const json &args);

} // namespace ssrf
