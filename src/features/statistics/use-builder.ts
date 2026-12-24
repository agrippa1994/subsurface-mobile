// AI-generated (Claude)
// The builder's fields, as the menus and switches of its form.
//
// Every option offered here comes out of StatsState::getUIState(), through `options`,
// so a combination the desktop would refuse cannot be asked for: there is no error for
// a form to show. A choice that takes others with it (an operation ending a binning)
// is decided there too.

import type { MenuRowProps } from '@/components/native-rows.types';
import type { StatsFeature, StatsVariableOption } from '@/models';
import { drawnAsRows } from '@/models/stats-chart-rows';
import {
  binnerLabel,
  chartDescription,
  chartOptionLabel,
  featureLabel,
  groupVariables,
  operationLabel,
  secondBinnerLabel,
  sortLabel,
  variableLabel,
} from '@/models/stats-chart-words';

import { useChartScreen, type ChartScreen } from './use-chart-screen';
import { t } from '@/i18n';

type ChoiceField = MenuRowProps<number> & { key: string };

/** A menu that has the choices by their place, so that they can be more than a name. */
function choiceOf<T>(
  field: Pick<ChoiceField, 'key' | 'label'>,
  options: readonly { value: T; label: string }[],
  isChosen: (value: T) => boolean,
  choose: (value: T) => void,
): ChoiceField {
  return {
    ...field,
    value: options.findIndex((option) => isChosen(option.value)),
    options: options.map(({ label }, value) => ({ value, label })),
    onChange: (index) => choose(options[index].value),
  };
}

function variableMenu(variables: readonly StatsVariableOption[]) {
  return groupVariables(variables).map((group) => ({
    title: group.title,
    options: group.variables.map(({ name }) => ({ value: name, label: variableLabel(name) })),
  }));
}

export function useBuilder() {
  const screen = useChartScreen();
  return { ...builderFields(screen), description: chartDescription(screen.config, screen.chart ?? undefined, screen.options), error: screen.error };
}

function builderFields(screen: ChartScreen) {
  const { options, config, change } = screen;
  if (!options) {
    return { first: null, second: null, fields: [], measures: [], display: [], features: [], setFeature: () => {} };
  }

  const first: MenuRowProps<string> = {
    // Unbinned, nothing is grouped: each dive sits somewhere along this variable.
    label: options.binners1[config.binner1] === 'none' ? t('builder.across') : t('builder.groupBy'),
    value: config.var1,
    groups: variableMenu(options.var1),
    onChange: (value) => change({ kind: 'var1', value }),
  };
  const second: MenuRowProps<string | null> = {
    label: t('builder.measure'),
    value: config.var2,
    groups: [
      // Without a second variable the chart counts dives.
      { options: [{ value: null, label: t('builder.numberOfDives') }] },
      ...variableMenu(options.var2),
    ],
    onChange: (value) => change({ kind: 'var2', value }),
  };

  const fields: ChoiceField[] = [];
  if (options.binners1.length > 0) {
    fields.push(
      choiceOf(
        { key: 'binner1', label: t('builder.steps') },
        options.binners1.map((name, value) => ({ value, label: binnerLabel(name) })),
        (value) => value === config.binner1,
        (value) => change({ kind: 'binner1', value }),
      ),
    );
  }

  const measures: ChoiceField[] = [];
  if (options.binners2.length > 0) {
    measures.push(
      choiceOf(
        { key: 'binner2', label: t('builder.varSteps', { variable: variableLabel(config.var2 ?? '') }) },
        options.binners2.map((name, value) => ({ value, label: secondBinnerLabel(name) })),
        (value) => value === config.binner2,
        (value) => change({ kind: 'binner2', value }),
      ),
    );
  }
  if (options.operations.length > 0) {
    measures.push(
      choiceOf(
        { key: 'operation', label: t('builder.calculate') },
        options.operations.map(({ key }) => ({ value: key, label: operationLabel(key) })),
        (value) => value === config.operation,
        (value) => change({ kind: 'operation', value }),
      ),
    );
  }

  // The kinds the desktop warns about go last.
  const charts = [...options.charts].sort((a, b) => Number(a.warning) - Number(b.warning));
  const display: ChoiceField[] = [
    choiceOf(
      { key: 'chart', label: t('builder.chart') },
      charts.map((chart) => ({ value: chart, label: chartOptionLabel(chart) })),
      ({ type, subtype }) => type === config.chart.type && subtype === config.chart.subtype,
      ({ type, subtype }) => change({ kind: 'chart', value: { type, subtype } }),
    ),
  ];
  if (options.sorts.length > 0) {
    display.push(
      choiceOf(
        { key: 'sort', label: t('builder.order') },
        options.sorts.map(({ key }) => ({ value: key, label: sortLabel(key) })),
        (value) => value === config.sort,
        (value) => change({ kind: 'sort', value }),
      ),
    );
  }

  return {
    first,
    second,
    fields,
    measures,
    display,
    // Rows always say their value, so there is nothing for that switch to do.
    features: options.features
      .filter((feature) => !(feature.key === 'labels' && screen.chart !== null && drawnAsRows(screen.chart)))
      .map((feature) => ({
        key: feature.key,
        label: featureLabel(feature.key),
        on: feature.on,
      })),
    setFeature: (key: StatsFeature, on: boolean) => change({ kind: 'feature', value: { key, on } }),
  };
}
