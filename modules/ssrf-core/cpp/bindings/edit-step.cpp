// AI-generated (Claude)
#include "edit-step.h"

#include "core/dive.h"
#include "core/divesite.h"

namespace ssrf {

void edit_step::changes_no_dive()
{
	if (!changed)
		changed.emplace();
}

void edit_step::changes(const struct dive &d)
{
	changes_no_dive();
	changed->insert(d.id);
}

void edit_step::is_about(const struct dive &d)
{
	facts["diveNumber"] = d.number;
	if (d.dive_site)
		facts["diveSite"] = d.dive_site->name;
}

} // namespace ssrf
