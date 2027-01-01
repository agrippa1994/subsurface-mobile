// AI-generated (Claude)
#include "dive-json.h"

#include <climits>
#include <cstdlib>

namespace dc {

namespace {

// Reads one field. Keeps what went wrong, unless it is that there is no such field.
class Fields {
public:
	Fields(dc_parser_t *parser, json &out) : parser(parser), out(out) {}

	template <typename T>
	bool get(const char *key, dc_field_type_t field, T &value)
	{
		return check(key, dc_parser_get_field(parser, field, 0, &value));
	}

	template <typename T>
	void copy(const char *key, dc_field_type_t field)
	{
		T value {};
		if (get(key, field, value))
			out[key] = value;
	}

	bool check(const char *key, dc_status_t status)
	{
		if (status != DC_STATUS_SUCCESS && status != DC_STATUS_UNSUPPORTED)
			out["failed"][key] = status_text(status);
		return status == DC_STATUS_SUCCESS;
	}

private:
	dc_parser_t *parser;
	json &out;
};

// -1 for DC_GASMIX_UNKNOWN and DC_SENSOR_NONE, which are the same number.
int index_or_none(unsigned int index)
{
	static_assert(DC_GASMIX_UNKNOWN == 0xFFFFFFFF && DC_SENSOR_NONE == 0xFFFFFFFF);
	return static_cast<int>(index);
}

struct Samples {
	json values = json::array();
	json names = json::array();

	template <typename... T>
	void add(dc_sample_type_t type, T... fields)
	{
		values.push_back(static_cast<int>(type));
		(values.push_back(fields), ...);
	}
};

void sample_cb(dc_sample_type_t type, const dc_sample_value_t *value, void *userdata)
{
	Samples &samples = *static_cast<Samples *>(userdata);
	switch (type) {
	case DC_SAMPLE_TIME:
	case DC_SAMPLE_TTS:
		samples.add(type, value->time);
		break;
	case DC_SAMPLE_DEPTH:
		samples.add(type, value->depth);
		break;
	case DC_SAMPLE_PRESSURE:
		samples.add(type, value->pressure.tank, value->pressure.value);
		break;
	case DC_SAMPLE_TEMPERATURE:
		samples.add(type, value->temperature);
		break;
	case DC_SAMPLE_EVENT: {
		int name = -1;
		// The name is only set for an event of this type.
		if (value->event.type == SAMPLE_EVENT_STRING && value->event.name) {
			name = static_cast<int>(samples.names.size());
			samples.names.push_back(value->event.name);
		}
		samples.add(type, value->event.type, value->event.time, value->event.flags, value->event.value, name);
		break;
	}
	case DC_SAMPLE_RBT:
		samples.add(type, value->rbt);
		break;
	case DC_SAMPLE_HEARTBEAT:
		samples.add(type, value->heartbeat);
		break;
	case DC_SAMPLE_BEARING:
		samples.add(type, value->bearing);
		break;
	case DC_SAMPLE_VENDOR:
		break;
	case DC_SAMPLE_SETPOINT:
		samples.add(type, value->setpoint);
		break;
	case DC_SAMPLE_PPO2:
		samples.add(type, index_or_none(value->ppo2.sensor), value->ppo2.value);
		break;
	case DC_SAMPLE_CNS:
		samples.add(type, value->cns);
		break;
	case DC_SAMPLE_DECO:
		samples.add(type, value->deco.type, value->deco.time, value->deco.depth, value->deco.tts);
		break;
	case DC_SAMPLE_GASMIX:
		samples.add(type, index_or_none(value->gasmix));
		break;
	case DC_SAMPLE_LOCATION:
		samples.add(type, value->location.latitude, value->location.longitude);
		break;
	}
}

json strings_json(dc_parser_t *parser)
{
	json out = json::array();
	for (unsigned int i = 0; i < 100; i++) {
		dc_field_string_t text = { nullptr, nullptr };
		if (dc_parser_get_field(parser, DC_FIELD_STRING, i, &text) != DC_STATUS_SUCCESS || !text.desc || !text.value)
			break;
		out.push_back({ text.desc, text.value });
		free(const_cast<char *>(text.value)); // The caller owns the value, not the description.
	}
	return out;
}

json gases_json(dc_parser_t *parser, unsigned int count)
{
	json out = json::array();
	for (unsigned int i = 0; i < count; i++) {
		dc_gasmix_t mix {};
		if (dc_parser_get_field(parser, DC_FIELD_GASMIX, i, &mix) == DC_STATUS_SUCCESS)
			out.push_back({ mix.oxygen, mix.helium, static_cast<int>(mix.usage) });
		else
			out.push_back(nullptr);
	}
	return out;
}

json tanks_json(dc_parser_t *parser)
{
	unsigned int count = 0;
	if (dc_parser_get_field(parser, DC_FIELD_TANK_COUNT, 0, &count) != DC_STATUS_SUCCESS)
		count = 0;
	json out = json::array();
	for (unsigned int i = 0; i < count; i++) {
		dc_tank_t tank {};
		tank.gasmix = DC_GASMIX_UNKNOWN;
		if (dc_parser_get_field(parser, DC_FIELD_TANK, i, &tank) == DC_STATUS_SUCCESS)
			out.push_back({ index_or_none(tank.gasmix), tank.type, tank.volume, tank.workpressure,
					tank.beginpressure, tank.endpressure, static_cast<int>(tank.usage) });
		else
			out.push_back(nullptr);
	}
	return out;
}

} // namespace

json dive_json(dc_parser_t *parser)
{
	json out = json::object();
	Fields fields(parser, out);

	dc_datetime_t when {};
	if (fields.check("datetime", dc_parser_get_datetime(parser, &when))) {
		out["datetime"] = { when.year, when.month, when.day, when.hour, when.minute, when.second,
				    when.timezone == DC_TIMEZONE_NONE ? json(nullptr) : json(when.timezone) };
	}
	fields.copy<unsigned int>("divetime", DC_FIELD_DIVETIME);
	fields.copy<double>("maxdepth", DC_FIELD_MAXDEPTH);
	fields.copy<double>("temperatureSurface", DC_FIELD_TEMPERATURE_SURFACE);
	fields.copy<double>("temperatureMaximum", DC_FIELD_TEMPERATURE_MAXIMUM);
	fields.copy<double>("temperatureMinimum", DC_FIELD_TEMPERATURE_MINIMUM);

	unsigned int gases = 0;
	fields.get("gases", DC_FIELD_GASMIX_COUNT, gases);

	// Some backends give a type only, and some change only one of the two.
	dc_salinity_t salinity = { DC_WATER_SALT, 1030.0 };
	if (fields.get("salinity", DC_FIELD_SALINITY, salinity))
		out["salinity"] = { static_cast<int>(salinity.type), salinity.density };
	fields.copy<double>("atmospheric", DC_FIELD_ATMOSPHERIC);
	dc_location_t location {};
	if (fields.get("location", DC_FIELD_LOCATION, location))
		out["location"] = { location.latitude, location.longitude };
	out["strings"] = strings_json(parser);
	dc_divemode_t divemode = DC_DIVEMODE_OC;
	if (fields.get("divemode", DC_FIELD_DIVEMODE, divemode))
		out["divemode"] = static_cast<int>(divemode);
	out["gases"] = gases_json(parser, gases);
	out["tanks"] = tanks_json(parser);

	if (!out.contains("failed")) {
		Samples samples;
		if (fields.check("samples", dc_parser_samples_foreach(parser, sample_cb, &samples))) {
			out["samples"] = std::move(samples.values);
			out["eventNames"] = std::move(samples.names);
		}
	}
	return out;
}

} // namespace dc
