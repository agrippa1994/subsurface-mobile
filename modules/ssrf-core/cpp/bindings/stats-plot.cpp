// AI-generated (Claude)
#include "stats-plot.h"

#include "core/dive.h"
#include "stats/statsvariables.h"

#include "ssrf-qstring.h"

#include <algorithm>
#include <cmath>
#include <numeric>
#include <string>
#include <tuple>

namespace ssrf {

namespace {

json number(double value)
{
	return std::isfinite(value) ? json(value) : json(nullptr);
}

json dive_ids(const std::vector<dive *> &dives)
{
	std::vector<int> ids;
	ids.reserve(dives.size());
	for (const dive *d : dives)
		ids.push_back(d->id);
	return ids;
}

// What a chart consists of follows from its family: StatsChart in src/types/stats-chart.ts
// names the fields of each, and tests/contract.test.ts holds the two together.
json new_chart(const char *family, const QString &title)
{
	return json{ { "family", family }, { "title", title.str() } };
}

json empty_chart(const QString &title)
{
	return new_chart("empty", title);
}

json count_axis(int max)
{
	return json{ { "kind", "count" }, { "title", "No. dives" }, { "min", 0 }, { "max", max }, { "decimals", 0 }, { "unit", "" } };
}

json value_axis(const StatsVariable &variable, double min, double max)
{
	return json{ { "kind", "value" }, { "title", variable.nameWithUnit().str() }, { "min", number(min) }, { "max", number(max) }, { "decimals", variable.decimals() }, { "unit", variable.unitSymbol().str() } };
}

// The axis the bins are on. A histogram's is a scale, and its bins have bounds on it;
// otherwise it is a row of names.
json bin_axis(const StatsVariable &category, const StatsBinner &binner, bool histogram, const StatsBin &last)
{
	json out = { { "kind", histogram ? "histogram" : "category" }, { "title", category.nameWithBinnerUnit(binner).str() } };
	if (histogram) {
		out["lastLabel"] = binner.formatUpperBound(last).str();
		out["lastBound"] = binner.upperBoundToFloat(last);
	}
	return out;
}

// What every bar, box and column of dots has: its place on that axis, what it is called and
// how many dives are in it.
json bin_item(const StatsBinner &binner, bool histogram, const StatsBin &bin, size_t index, size_t count)
{
	json item = {
		{ "label", binner.format(bin).str() },
		{ "full", binner.formatWithUnit(bin).str() },
		{ "count", static_cast<int>(count) },
	};
	if (histogram) {
		item["from"] = binner.lowerBoundToFloat(bin);
		item["to"] = binner.upperBoundToFloat(bin);
		// The tick it contributes (createHistogramAxis()).
		item["tick"] = binner.formatLowerBound(bin).str();
		item["prefer"] = binner.preferBin(bin);
	} else {
		item["from"] = static_cast<double>(index) - 0.5;
		item["to"] = static_cast<double>(index) + 0.5;
	}
	return item;
}

size_t count_of(const std::vector<dive *> &dives)
{
	return dives.size();
}

size_t count_of(const StatsOperationResults &results)
{
	return results.dives.size();
}

template <typename Bin>
void sort_by_count(std::vector<Bin> &bins)
{
	std::sort(bins.begin(), bins.end(),
		  [](const Bin &b1, const Bin &b2) { return count_of(b1.value) > count_of(b2.value); });
}

// getMinMaxValue(): what a value axis spans. 0 to 0 without a value.
class extent {
public:
	void add(double v)
	{
		if (std::isnan(v))
			return;
		min_ = found_ ? std::min(min_, v) : v;
		max_ = found_ ? std::max(max_, v) : v;
		found_ = true;
	}
	double min() const { return min_; }
	double max() const { return max_; }

private:
	double min_ = 0.0, max_ = 0.0;
	bool found_ = false;
};

json results_json(const StatsOperationResults &results)
{
	return json{
		{ "median", number(results.median) },
		{ "mean", number(results.mean) },
		{ "timeWeightedMean", number(results.timeWeightedMean) },
		{ "sum", number(results.sum) },
		{ "min", number(results.min) },
		{ "max", number(results.max) },
	};
}

// BarPlotData: bins of a second variable inside bins of the first. Different category
// bins can have different value bins, so the union is kept sorted as they turn up.
struct BinDives {
	StatsBinPtr bin;
	std::vector<std::vector<dive *>> dives;
	int total;
};

struct BarPlotData {
	std::vector<BinDives> hbins;
	std::vector<StatsBinPtr> vbins;
	int maxCount = 0;
	int maxCategoryCount = 0;

	BarPlotData(std::vector<StatsBinDives> &categoryBins, const StatsBinner &valueBinner)
	{
		for (auto &[bin, dives] : categoryBins) {
			hbins.push_back({ std::move(bin), std::vector<std::vector<dive *>>(vbins.size()), 0 });
			for (auto &[vbin, binDives] : valueBinner.bin_dives(dives, false)) {
				auto it = std::lower_bound(vbins.begin(), vbins.end(), vbin,
							   [](const StatsBinPtr &p, const StatsBinPtr &b) { return *p < *b; });
				ptrdiff_t pos = it - vbins.begin();
				if (it == vbins.end() || **it != *vbin) {
					vbins.insert(it, std::move(vbin));
					for (auto &[b, v, total] : hbins)
						v.insert(v.begin() + pos, std::vector<dive *>());
				}
				int count = static_cast<int>(binDives.size());
				hbins.back().dives[pos] = std::move(binDives);
				hbins.back().total += count;
				maxCount = std::max(maxCount, count);
			}
			maxCategoryCount = std::max(maxCategoryCount, hbins.back().total);
		}
	}
};

json segments_json(const std::vector<std::vector<dive *>> &bins)
{
	json out = json::array();
	for (const auto &bin : bins)
		out.push_back({ { "count", static_cast<int>(bin.size()) }, { "dives", dive_ids(bin) } });
	return out;
}

json series_names(const std::vector<StatsBinPtr> &vbins, const StatsBinner &binner)
{
	json out = json::array();
	for (const auto &vbin : vbins)
		out.push_back(binner.formatWithUnit(*vbin).str());
	return out;
}

// StatsView::plotBarChart and plotHistogramStackedChart
json plot_bar_chart(const std::vector<dive *> &dives, ChartSubType subType, ChartSortMode sortMode, bool histogram,
		    const StatsVariable &category, const StatsBinner &binner,
		    const StatsVariable &value, const StatsBinner &valueBinner)
{
	QString title = value.nameWithBinnerUnit(valueBinner);
	std::vector<StatsBinDives> categoryBins = binner.bin_dives(dives, histogram);
	if (categoryBins.empty())
		return empty_chart(title);
	if (!histogram && sortMode == ChartSortMode::Count)
		sort_by_count(categoryBins);

	bool isStacked = histogram || subType == ChartSubType::VerticalStacked || subType == ChartSubType::HorizontalStacked;
	bool isHorizontal = subType == ChartSubType::HorizontalGrouped || subType == ChartSubType::HorizontalStacked;

	json out = new_chart("segments", title);
	out["horizontal"] = isHorizontal;
	out["histogram"] = histogram;
	out["stacked"] = isStacked;
	out["catAxis"] = bin_axis(category, binner, histogram, *categoryBins.back().bin);

	BarPlotData data(categoryBins, valueBinner);
	out["valAxis"] = count_axis(isStacked ? data.maxCategoryCount : data.maxCount);
	out["series"] = series_names(data.vbins, valueBinner);

	json items = json::array();
	for (const auto &[hbin, binDives, total] : data.hbins) {
		json item = bin_item(binner, histogram, *hbin, items.size(), total);
		item["segments"] = segments_json(binDives);
		items.push_back(std::move(item));
	}
	out["items"] = items;
	return out;
}

// StatsView::plotValueChart and plotHistogramValueChart.
json plot_value_chart(const std::vector<dive *> &dives, ChartSubType subType, ChartSortMode sortMode, bool histogram,
		      const StatsVariable &category, const StatsBinner &binner,
		      const StatsVariable &value, StatsOperation operation)
{
	QString title = QStringLiteral("%1 (%2)").arg(value.name(), StatsVariable::operationName(operation));
	std::vector<StatsBinOp> categoryBins = value.bin_operations(binner, dives, histogram);
	if (categoryBins.empty())
		return empty_chart(title);

	if (sortMode == ChartSortMode::Count) {
		sort_by_count(categoryBins);
	} else if (sortMode == ChartSortMode::Value) {
		std::sort(categoryBins.begin(), categoryBins.end(),
			  [operation](const StatsBinOp &b1, const StatsBinOp &b2) { return b1.value.get(operation) < b2.value.get(operation); });
	}

	extent values;
	for (const auto &[bin, res] : categoryBins) {
		if (res.isValid())
			values.add(res.get(operation));
	}

	json out = new_chart("values", title);
	out["horizontal"] = subType == ChartSubType::Horizontal;
	out["histogram"] = histogram;
	out["catAxis"] = bin_axis(category, binner, histogram, *categoryBins.back().bin);
	// A categorical value chart starts at 0; a histogram only reaches below it when
	// the values do.
	out["valAxis"] = value_axis(value, histogram ? std::min(0.0, values.min()) : 0.0, values.max());

	json items = json::array();
	for (const auto &[bin, res] : categoryBins) {
		json item = bin_item(binner, histogram, *bin, items.size(), res.dives.size());
		item["value"] = res.isValid() ? number(res.get(operation)) : json(nullptr);
		item["operations"] = res.isValid() ? results_json(res) : json(nullptr);
		item["dives"] = dive_ids(res.dives);
		items.push_back(std::move(item));
	}
	out["items"] = items;
	return out;
}

// StatsView::plotDiscreteCountChart and plotHistogramCountChart
json plot_count_chart(const std::vector<dive *> &dives, ChartSubType subType, ChartSortMode sortMode, bool histogram,
		      const StatsVariable &category, const StatsBinner &binner)
{
	QString title = histogram ? category.name() : category.nameWithBinnerUnit(binner);
	std::vector<StatsBinDives> categoryBins = binner.bin_dives(dives, histogram);
	if (categoryBins.empty())
		return empty_chart(title);
	if (!histogram && sortMode == ChartSortMode::Count)
		sort_by_count(categoryBins);

	size_t total = 0, most = 0;
	for (const auto &[bin, binDives] : categoryBins) {
		total += binDives.size();
		most = std::max(most, binDives.size());
	}

	json out = new_chart("counts", title);
	out["horizontal"] = subType == ChartSubType::Horizontal;
	out["histogram"] = histogram;
	out["catAxis"] = bin_axis(category, binner, histogram, *categoryBins.back().bin);
	out["valAxis"] = count_axis(static_cast<int>(most));

	json items = json::array();
	for (const auto &[bin, binDives] : categoryBins) {
		json item = bin_item(binner, histogram, *bin, items.size(), binDives.size());
		item["total"] = static_cast<int>(total);
		item["dives"] = dive_ids(binDives);
		items.push_back(std::move(item));
	}
	out["items"] = items;

	const bool numeric = histogram && category.type() == StatsVariable::Type::Numeric;
	out["mean"] = numeric ? number(category.mean(dives)) : json(nullptr);
	out["median"] = numeric ? number(category.quartiles(dives).q2) : json(nullptr);
	return out;
}

// StatsView::plotPieChart and the slice selection of the PieSeries constructor.
json plot_pie_chart(const std::vector<dive *> &dives, ChartSortMode sortMode,
		    const StatsVariable &category, const StatsBinner &binner)
{
	QString title = category.nameWithBinnerUnit(binner);
	std::vector<StatsBinDives> categoryBins = binner.bin_dives(dives, false);
	if (categoryBins.empty())
		return empty_chart(title);

	std::vector<std::pair<QString, std::vector<dive *>>> data;
	data.reserve(categoryBins.size());
	for (auto &[bin, binDives] : categoryBins)
		data.emplace_back(binner.formatWithUnit(*bin), std::move(binDives));

	const int smallest_slice_percentage = 5;
	const int min_slices = 5;

	int totalCount = 0;
	for (const auto &[name, binDives] : data)
		totalCount += static_cast<int>(binDives.size());

	std::vector<int> sorted(data.size());
	std::iota(sorted.begin(), sorted.end(), 0);
	std::sort(sorted.begin(), sorted.end(), [&data](int idx1, int idx2) {
		return std::make_tuple(-static_cast<long>(data[idx1].second.size()), idx1) <
		       std::make_tuple(-static_cast<long>(data[idx2].second.size()), idx2);
	});
	auto it = std::find_if(sorted.begin(), sorted.end(), [count = totalCount, &data](int idx) {
		return static_cast<int>(data[idx].second.size()) * 100 / count < smallest_slice_percentage;
	});
	if (it - sorted.begin() < min_slices) {
		int sum = 0;
		for (auto it2 = sorted.begin(); it2 != it; ++it2)
			sum += static_cast<int>(data[*it2].second.size());
		while (it != sorted.end() && sum * 2 < totalCount && it - sorted.begin() < min_slices) {
			sum += static_cast<int>(data[*it].second.size());
			++it;
		}
	}
	if (sorted.end() - it == 1)
		++it;
	if (sortMode == ChartSortMode::Bin) {
		std::sort(sorted.begin(), it);
		std::sort(it, sorted.end());
	}

	json items = json::array();
	json series = json::array();
	int act = 0;
	for (auto it2 = sorted.begin(); it2 != it; ++it2) {
		const auto &[name, binDives] = data[*it2];
		int count = static_cast<int>(binDives.size());
		items.push_back({
			{ "label", name.str() },
			{ "full", name.str() },
			{ "from", act },
			{ "to", act + count },
			{ "count", count },
			{ "total", totalCount },
			{ "dives", dive_ids(binDives) },
		});
		series.push_back(name.str());
		act += count;
	}
	if (it != sorted.end()) {
		std::vector<dive *> otherDives;
		json other = json::array();
		int count = 0;
		for (auto it2 = it; it2 != sorted.end(); ++it2) {
			const auto &[name, binDives] = data[*it2];
			other.push_back({ { "name", name.str() }, { "count", static_cast<int>(binDives.size()) } });
			count += static_cast<int>(binDives.size());
			otherDives.insert(otherDives.end(), binDives.begin(), binDives.end());
		}
		// A dive with two buddies is in two of those bins, and one row of a list.
		std::sort(otherDives.begin(), otherDives.end());
		otherDives.erase(std::unique(otherDives.begin(), otherDives.end()), otherDives.end());
		QString name = QStringLiteral("other (%1 items)").arg(other.size());
		items.push_back({
			{ "label", name.str() },
			{ "full", name.str() },
			{ "from", act },
			{ "to", act + count },
			{ "count", count },
			{ "total", totalCount },
			{ "other", other },
			{ "dives", dive_ids(otherDives) },
		});
		series.push_back(name.str());
	}

	json out = new_chart("pie", title);
	out["series"] = series;
	out["items"] = items;
	return out;
}

// StatsView::plotDiscreteBoxChart and plotHistogramBoxChart.
json plot_box_chart(const std::vector<dive *> &dives, bool histogram,
		    const StatsVariable &category, const StatsBinner &binner, const StatsVariable &value)
{
	QString title = value.name();
	std::vector<StatsBinQuartiles> categoryBins = value.bin_quartiles(binner, dives, histogram);
	if (categoryBins.empty())
		return empty_chart(title);

	extent values;
	for (const auto &[bin, q] : categoryBins) {
		values.add(q.min);
		values.add(q.max);
	}

	json out = new_chart("boxes", title);
	out["histogram"] = histogram;
	out["catAxis"] = bin_axis(category, binner, histogram, *categoryBins.back().bin);
	out["valAxis"] = value_axis(value, values.min(), values.max());

	json items = json::array();
	for (const auto &[bin, q] : categoryBins) {
		json item = bin_item(binner, histogram, *bin, items.size(), q.dives.size());
		item["dives"] = dive_ids(q.dives);
		item["box"] = nullptr;
		if (q.isValid())
			item["box"] = { { "min", q.min }, { "q1", q.q1 }, { "q2", q.q2 }, { "q3", q.q3 }, { "max", q.max } };
		items.push_back(std::move(item));
	}
	out["items"] = items;
	return out;
}

// StatsView::plotDiscreteScatter
json plot_discrete_scatter(const std::vector<dive *> &dives, const StatsVariable &category,
			   const StatsBinner &binner, const StatsVariable &value)
{
	QString title = value.name();
	std::vector<StatsBinValues> categoryBins = value.bin_values(binner, dives, false);
	if (categoryBins.empty())
		return empty_chart(title);

	extent values;
	json xs = json::array(), ys = json::array(), ids = json::array(), items = json::array();
	for (const auto &[bin, array] : categoryBins) {
		std::vector<dive *> binDives;
		binDives.reserve(array.size());
		for (const auto &[v, d] : array) {
			values.add(v);
			xs.push_back(static_cast<double>(items.size()));
			ys.push_back(v);
			ids.push_back(d->id);
			binDives.push_back(d);
		}
		json item = bin_item(binner, false, *bin, items.size(), array.size());
		item["dives"] = dive_ids(binDives);
		StatsQuartiles quartiles = StatsVariable::quartiles(array);
		item["quartiles"] = nullptr;
		if (quartiles.isValid())
			item["quartiles"] = { { "q1", quartiles.q1 }, { "q2", quartiles.q2 }, { "q3", quartiles.q3 } };
		items.push_back(std::move(item));
	}

	json out = new_chart("dots", title);
	out["histogram"] = false;
	out["catAxis"] = bin_axis(category, binner, false, *categoryBins.back().bin);
	out["valAxis"] = value_axis(value, values.min(), values.max());
	out["points"] = { { "x", xs }, { "y", ys }, { "dives", ids } };
	out["items"] = items;
	return out;
}

// is_linear_regression() of statsview.cpp, verbatim apart from std::abs: upstream's
// unqualified abs() can resolve to the integer one depending on the C++ library.
bool is_linear_regression(int sample_size, double cov, double sx2, double sy2)
{
	if (sample_size < 2)
		return false;
	if (sample_size <= 2)
		return true;

	const double tval[] = { 12.709, 4.303, 3.182, 2.776, 2.571, 2.447, 2.201, 2.120, 2.080, 2.056, 2.021, 1.960, 1.960 };
	const int t_df[] = { 1, 2, 3, 4, 5, 6, 11, 16, 21, 26, 40, 100, 100000 };
	int df = sample_size - 2;
	double t = (cov / sx2) / sqrt(((sy2 - cov * cov / sx2) / static_cast<double>(df)) / sx2);
	for (int i = static_cast<int>(std::size(tval)) - 2; i >= 0; i--) {
		if (df >= t_df[i]) {
			double t_lookup = tval[i] - (tval[i] - tval[i + 1]) * (df - t_df[i]) / (t_df[i + 1] - t_df[i]);
			return std::abs(t) >= t_lookup;
		}
	}
	return true;
}

// linear_regression() of statsview.cpp and the confidence area of regressionitem.cpp,
// which draws the line over the axis; here, over the data. Null when upstream draws
// neither, because the fit is not significant or the data has no spread in x.
json regression_json(const std::vector<StatsScatterItem> &v)
{
	int n = static_cast<int>(v.size());
	if (n < 2)
		return nullptr;
	double avg_x = 0.0, avg_y = 0.0;
	for (const auto &[x, y, d] : v) {
		avg_x += x;
		avg_y += y;
	}
	avg_x /= n;
	avg_y /= n;

	double cov = 0.0, sx2 = 0.0, sy2 = 0.0;
	for (const auto &[x, y, d] : v) {
		cov += (x - avg_x) * (y - avg_y);
		sx2 += (x - avg_x) * (x - avg_x);
		sy2 += (y - avg_y) * (y - avg_y);
	}
	if (std::fabs(sx2) < 1e-10 || !is_linear_regression(n, cov, sx2, sy2))
		return nullptr;

	double a = cov / sx2;
	double b = avg_y - a * avg_x;
	double res2 = 0.0;
	for (const auto &[x, y, d] : v)
		res2 += (y - a * x - b) * (y - a * x - b);
	double r2 = sy2 > 0.0 ? 1.0 - res2 / sy2 : 1.0;

	double minX = v.front().x, maxX = v.back().x;
	json band = json::array();
	if (n > 2) {
		const int samples = 51;
		for (int i = 0; i < samples; ++i) {
			double x = (maxX - minX) / (samples - 1) * i + minX;
			double half = 1.960 * sqrt(res2 / (n - 2) * (1.0 / n + (x - avg_x) * (x - avg_x) / (n - 1) * (n - 2) / sx2));
			band.push_back({ { "x", x }, { "low", a * x + b - half }, { "high", a * x + b + half } });
		}
	}
	return json{ { "a", a }, { "b", b }, { "r2", r2 }, { "n", n }, { "fromX", minX }, { "toX", maxX }, { "band", band } };
}

// StatsView::plotScatter
json plot_scatter(const std::vector<dive *> &dives, const StatsVariable &category, const StatsVariable &value)
{
	QString title = QStringLiteral("%1 vs. %2").arg(value.name(), category.name());
	std::vector<StatsScatterItem> points = category.scatter(value, dives);
	if (points.empty())
		return empty_chart(title);

	extent values;
	json xs = json::array(), ys = json::array(), ids = json::array();
	for (const auto &[x, y, d] : points) {
		values.add(y);
		xs.push_back(x);
		ys.push_back(y);
		ids.push_back(d->id);
	}

	json out = new_chart("scatter", title);
	bool dates = category.type() == StatsVariable::Type::Continuous;
	out["catAxis"] = dates ? json{ { "kind", "date" }, { "title", category.nameWithUnit().str() }, { "min", points.front().x }, { "max", points.back().x } }
			       : value_axis(category, points.front().x, points.back().x);
	out["valAxis"] = value_axis(value, values.min(), values.max());
	out["points"] = { { "x", xs }, { "y", ys }, { "dives", ids } };
	out["regression"] = regression_json(points);
	return out;
}

} // namespace

// StatsView::plotChart
json plot_stats_chart(const StatsState &state, const std::vector<struct dive *> &dives)
{
	const json nothing = empty_chart(QString());
	const ChartType type = state.type;
	const StatsVariable *var1 = state.var1, *var2 = state.var2;
	if (!var1)
		return nothing;

	// The three that make do with one variable, or without a binner.
	if (type == ChartType::ScatterPlot)
		return var2 ? plot_scatter(dives, *var1, *var2) : nothing;
	if (!state.var1Binner)
		return nothing;
	const StatsBinner &binner = *state.var1Binner;
	if (type == ChartType::DiscreteCount || type == ChartType::HistogramCount)
		return plot_count_chart(dives, state.subtype, state.sortMode1, type == ChartType::HistogramCount, *var1, binner);
	if (type == ChartType::Pie)
		return plot_pie_chart(dives, state.sortMode1, *var1, binner);

	if (!var2)
		return nothing;
	switch (type) {
	case ChartType::DiscreteBar:
	case ChartType::HistogramStacked:
		if (!state.var2Binner)
			return nothing;
		return plot_bar_chart(dives, state.subtype, state.sortMode1, type == ChartType::HistogramStacked, *var1, binner, *var2, *state.var2Binner);
	case ChartType::DiscreteValue:
	case ChartType::HistogramValue:
		return plot_value_chart(dives, state.subtype, state.sortMode1, type == ChartType::HistogramValue, *var1, binner, *var2, state.var2Operation);
	case ChartType::DiscreteBox:
	case ChartType::HistogramBox:
		return plot_box_chart(dives, type == ChartType::HistogramBox, *var1, binner, *var2);
	case ChartType::DiscreteScatter:
		return plot_discrete_scatter(dives, *var1, binner, *var2);
	default:
		return nothing;
	}
}

} // namespace ssrf
