// AI-generated (Claude)
#include "stats-config.h"

#include "api-errors.h"

#include "stats/statsvariables.h"

#include "ssrf-qstring.h"

#include <string>

namespace ssrf {

namespace {

// --- Names for the enums: stable in a persisted configuration, whatever upstream
// does to their order. ------------------------------------------------------------

template <typename E>
struct named {
	E value;
	const char *name;
};

const named<ChartType> chart_types[] = {
	{ ChartType::DiscreteBar, "DiscreteBar" },
	{ ChartType::DiscreteValue, "DiscreteValue" },
	{ ChartType::DiscreteCount, "DiscreteCount" },
	{ ChartType::DiscreteBox, "DiscreteBox" },
	{ ChartType::DiscreteScatter, "DiscreteScatter" },
	{ ChartType::Pie, "Pie" },
	{ ChartType::HistogramCount, "HistogramCount" },
	{ ChartType::HistogramValue, "HistogramValue" },
	{ ChartType::HistogramBox, "HistogramBox" },
	{ ChartType::HistogramStacked, "HistogramStacked" },
	{ ChartType::ScatterPlot, "ScatterPlot" },
	{ ChartType::Invalid, "Invalid" },
};

const named<ChartSubType> chart_subtypes[] = {
	{ ChartSubType::Vertical, "Vertical" },
	{ ChartSubType::VerticalGrouped, "VerticalGrouped" },
	{ ChartSubType::VerticalStacked, "VerticalStacked" },
	{ ChartSubType::Horizontal, "Horizontal" },
	{ ChartSubType::HorizontalGrouped, "HorizontalGrouped" },
	{ ChartSubType::HorizontalStacked, "HorizontalStacked" },
	{ ChartSubType::Dots, "Dots" },
	{ ChartSubType::Box, "Box" },
	{ ChartSubType::Pie, "Pie" },
};

const named<ChartSortMode> sort_modes[] = {
	{ ChartSortMode::Bin, "Bin" },
	{ ChartSortMode::Count, "Count" },
	{ ChartSortMode::Value, "Value" },
};

const named<StatsOperation> operations[] = {
	{ StatsOperation::Median, "Median" },
	{ StatsOperation::Mean, "Mean" },
	{ StatsOperation::TimeWeightedMean, "TimeWeightedMean" },
	{ StatsOperation::Sum, "Sum" },
	{ StatsOperation::Min, "Min" },
	{ StatsOperation::Max, "Max" },
	{ StatsOperation::Invalid, "Invalid" },
};

template <typename E, size_t N>
const char *name_of(const named<E> (&table)[N], E value)
{
	for (const auto &entry : table) {
		if (entry.value == value)
			return entry.name;
	}
	return table[0].name;
}

template <typename E, size_t N>
bool value_of(const named<E> (&table)[N], const std::string &name, E &out)
{
	for (const auto &entry : table) {
		if (name == entry.name) {
			out = entry.value;
			return true;
		}
	}
	return false;
}

int chart_id(ChartType type, ChartSubType subtype)
{
	// StatsState's own encoding, see toInt() in statsstate.cpp.
	return (static_cast<int>(type) << 16) | static_cast<int>(subtype);
}

int variable_id(const std::string &name)
{
	for (size_t i = 0; i < stats_variables.size(); ++i) {
		if (stats_variables[i]->name().str() == name)
			return static_cast<int>(i);
	}
	return -1;
}

// --- The configuration ------------------------------------------------------------

std::string text(const json &object, const char *key)
{
	auto it = object.find(key);
	return it != object.end() && it->is_string() ? it->get<std::string>() : std::string();
}

void set_chart(StatsState &state, const json &chart)
{
	ChartType type;
	ChartSubType subtype;
	if (value_of(chart_types, text(chart, "type"), type) && value_of(chart_subtypes, text(chart, "subtype"), subtype))
		state.chartChanged(chart_id(type, subtype));
}

void set_operation(StatsState &state, const std::string &name)
{
	StatsOperation operation;
	if (value_of(operations, name, operation))
		state.var2OperationChanged(static_cast<int>(operation));
}

void set_sort(StatsState &state, const std::string &name)
{
	ChartSortMode mode;
	if (value_of(sort_modes, name, mode))
		state.sortMode1Changed(static_cast<int>(mode));
}

void set_var2(StatsState &state, const std::string &name)
{
	// -1 is StatsState's own "none", and an unknown name lands there too.
	state.var2Changed(variable_id(name));
}

const struct {
	const char *key;
	bool StatsState::*member;
	const char *upstream; // The name the feature list gives it.
} features[] = {
	{ "labels", &StatsState::labels, "labels" },
	{ "legend", &StatsState::legend, "legend" },
	{ "median", &StatsState::median, "median" },
	{ "mean", &StatsState::mean, "mean" },
	{ "quartiles", &StatsState::quartiles, "quartiles" },
	{ "regression", &StatsState::regression, "linear regression" },
	{ "confidence", &StatsState::confidence, "95% confidence area" },
};

// Rebuilds the state in the order the choices constrain each other: a binner is only
// meaningful for its variable, and a chart only once all else is decided, so a saved
// non-recommended chart survives as the user chose it (validate(false) keeps it).
} // namespace

StatsState stats_state_from(const json &config)
{
	StatsState state;
	if (!config.is_object())
		return state;

	int var1 = variable_id(text(config, "var1"));
	if (var1 >= 0)
		state.var1Changed(var1);
	set_var2(state, text(config, "var2"));

	StatsState::UIState ui = state.getUIState();
	auto binner1 = config.find("binner1");
	if (binner1 != config.end() && binner1->is_number_integer() && !ui.binners1.binners.empty())
		state.binner1Changed(binner1->get<int>());

	ui = state.getUIState();
	auto binner2 = config.find("binner2");
	if (binner2 != config.end() && binner2->is_number_integer() && !ui.binners2.binners.empty())
		state.binner2Changed(binner2->get<int>());

	set_operation(state, text(config, "operation"));

	auto chart = config.find("chart");
	if (chart != config.end() && chart->is_object())
		set_chart(state, *chart);
	set_sort(state, text(config, "sort"));

	auto saved = config.find("features");
	if (saved != config.end() && saved->is_object()) {
		for (const auto &feature : features)
			state.*feature.member = saved->value(feature.key, state.*feature.member);
	}
	return state;
}

void apply_stats_change(StatsState &state, const json &change)
{
	std::string kind = text(change, "kind");
	const json &value = change.contains("value") ? change.at("value") : json();
	if (kind == "var1") {
		int id = value.is_string() ? variable_id(value.get<std::string>()) : -1;
		if (id >= 0)
			state.var1Changed(id);
	} else if (kind == "var2") {
		set_var2(state, value.is_string() ? value.get<std::string>() : std::string());
	} else if (kind == "binner1" && value.is_number_integer()) {
		state.binner1Changed(value.get<int>());
	} else if (kind == "binner2" && value.is_number_integer()) {
		state.binner2Changed(value.get<int>());
	} else if (kind == "operation" && value.is_string()) {
		set_operation(state, value.get<std::string>());
	} else if (kind == "chart" && value.is_object()) {
		set_chart(state, value);
	} else if (kind == "sort" && value.is_string()) {
		set_sort(state, value.get<std::string>());
	} else if (kind == "feature" && value.is_object()) {
		std::string key = text(value, "key");
		for (const auto &feature : features) {
			if (key == feature.key)
				state.*feature.member = value.value("on", false);
		}
	} else {
		throw api_error("unknown statistics change: " + kind);
	}
}

json stats_config_json(const StatsState &state, const StatsState::UIState &ui)
{
	json out = {
		{ "var1", state.var1 ? state.var1->name().str() : std::string() },
		{ "var2", state.var2 ? json(state.var2->name().str()) : json(nullptr) },
		{ "binner1", ui.binners1.selected },
		{ "binner2", ui.binners2.selected },
		{ "operation", name_of(operations, state.var2Operation) },
		{ "chart", { { "type", name_of(chart_types, state.type) }, { "subtype", name_of(chart_subtypes, state.subtype) } } },
		{ "sort", name_of(sort_modes, state.sortMode1) },
	};
	json saved = json::object();
	for (const auto &feature : features)
		saved[feature.key] = state.*feature.member;
	out["features"] = saved;
	return out;
}

namespace {

const char *type_name(const StatsVariable &variable)
{
	switch (variable.type()) {
	case StatsVariable::Type::Discrete:
		return "discrete";
	case StatsVariable::Type::Continuous:
		return "continuous";
	default:
		return "numeric";
	}
}

json strings_json(const std::vector<QString> &strings)
{
	json out = json::array();
	for (const QString &s : strings)
		out.push_back(s.str());
	return out;
}

} // namespace

json stats_options_json(const StatsState::UIState &ui)
{
	json var1 = json::array();
	for (const auto &variable : ui.var1.variables) {
		const StatsVariable &v = *stats_variables[variable.id];
		var1.push_back({ { "name", v.name().str() }, { "type", type_name(v) }, { "unit", v.unitSymbol().str() } });
	}
	json var2 = json::array();
	for (const auto &variable : ui.var2.variables) {
		if (variable.id < 0)
			continue; // "none" is the null of the configuration.
		const StatsVariable &v = *stats_variables[variable.id];
		var2.push_back({ { "name", v.name().str() }, { "type", type_name(v) }, { "unit", v.unitSymbol().str() } });
	}

	json charts = json::array();
	for (const auto &chart : ui.charts.charts) {
		auto type = static_cast<ChartType>(chart.id >> 16);
		charts.push_back({
			{ "type", name_of(chart_types, type) },
			{ "subtype", name_of(chart_subtypes, chart.subtype) },
			{ "name", chart.name.str() },
			{ "subtypeName", chart.subtypeName.str() },
			{ "warning", chart.warning },
			{ "selected", chart.id == ui.charts.selected },
		});
	}

	json operations_out = json::array();
	for (const auto &operation : ui.operations2.variables) {
		operations_out.push_back({
			{ "key", name_of(operations, static_cast<StatsOperation>(operation.id)) },
			{ "name", operation.name.str() },
		});
	}

	json sorts = json::array();
	for (const auto &mode : ui.sortMode1.variables)
		sorts.push_back({ { "key", name_of(sort_modes, static_cast<ChartSortMode>(mode.id)) }, { "name", mode.name.str() } });

	json features_out = json::array();
	for (const auto &feature : ui.features) {
		for (const auto &known : features) {
			if (feature.name.str() == known.upstream)
				features_out.push_back({ { "key", known.key }, { "on", feature.selected } });
		}
	}

	return json{
		{ "var1", var1 },
		{ "var2", var2 },
		{ "binners1", strings_json(ui.binners1.binners) },
		{ "binners2", strings_json(ui.binners2.binners) },
		{ "operations", operations_out },
		{ "sorts", sorts },
		{ "charts", charts },
		{ "features", features_out },
	};
}

} // namespace ssrf
