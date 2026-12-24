// AI-generated (Claude)
// The symbols the app draws. Screens and models name one by its SF Symbol, and this table
// has the Material Symbol Android draws for it. A name that is not here is not an
// `SFSymbol`, so a symbol only one platform would draw does not compile.
//
// After adding one, run scripts/fetch-material-icons.mjs, which gets the drawing for Compose.

import type { SymbolViewProps } from 'expo-symbols';

// Both name types, taken from expo-symbols' own props rather than its
// transitive dependency and internal build paths.
type SymbolName = SymbolViewProps['name'];
type AppleSymbol = Exclude<SymbolName, object>;
type AndroidSymbol = NonNullable<Extract<SymbolName, object>['android']>;

/** SF Symbol -> Material Symbol, for every symbol the app draws. */
export const MATERIAL_SYMBOLS = {
  'arrow.down': 'arrow_downward',
  'arrow.down.circle': 'download',
  'arrow.triangle.merge': 'merge',
  'arrow.up': 'arrow_upward',
  'arrow.down.to.line': 'vertical_align_bottom',
  'arrow.uturn.backward': 'undo',
  'bag.fill': 'luggage',
  'arrow.uturn.forward': 'redo',
  checkmark: 'check',
  checklist: 'checklist',
  'chart.bar': 'bar_chart',
  'chart.bar.fill': 'bar_chart',
  'chart.line.downtrend.xyaxis': 'trending_down',
  'chart.xyaxis.line': 'show_chart',
  calendar: 'calendar_month',
  'calendar.day.timeline.left': 'calendar_view_week',
  'circle.hexagongrid': 'bubble_chart',
  'checkmark.circle.fill': 'check_circle',
  'checkmark.icloud': 'cloud_done',
  'chevron.right': 'chevron_right',
  circle: 'radio_button_unchecked',
  clock: 'schedule',
  'clock.arrow.circlepath': 'history',
  'cylinder.fill': 'propane_tank',
  'exclamationmark.triangle': 'warning',
  gearshape: 'settings',
  'icloud.and.arrow.up': 'cloud_upload',
  'info.circle': 'info',
  'icloud.slash': 'cloud_off',
  ellipsis: 'more_vert',
  'list.bullet': 'format_list_bulleted',
  'list.bullet.clipboard': 'assignment',
  location: 'location_searching',
  'location.fill': 'my_location',
  magnifyingglass: 'search',
  map: 'map',
  mappin: 'location_on',
  'mappin.and.ellipse': 'location_on',
  'mappin.slash': 'location_off',
  'minus.circle': 'remove_circle_outline',
  pencil: 'edit',
  'person.2.fill': 'group',
  'person.crop.circle.badge.questionmark': 'person_search',
  'person.text.rectangle': 'badge',
  'person.fill.checkmark': 'how_to_reg',
  'photo.on.rectangle': 'photo_library',
  'play.fill': 'play_arrow',
  plus: 'add',
  'plus.circle': 'add_circle',
  'questionmark.circle': 'help',
  'square.and.arrow.down': 'save',
  'scalemass.fill': 'fitness_center',
  'square.and.arrow.up': 'share',
  'square.and.pencil': 'edit_square',
  suitcase: 'luggage',
  'text.badge.plus': 'playlist_add',
  star: 'star_outline',
  'star.fill': 'star',
  'thermometer.medium': 'thermostat',
  timer: 'timer',
  'tshirt.fill': 'checkroom',
  'slider.horizontal.3': 'tune',
  'water.waves': 'waves',
  wind: 'air',
  'wrench.and.screwdriver': 'build',
  percent: 'percent',
  folder: 'folder_open',
  'doc.on.doc': 'content_copy',
  'arrow.up.right.square': 'open_in_new',
  xmark: 'close',
  'arrow.up.left.and.arrow.down.right': 'open_in_full',
  'checkmark.circle': 'task_alt',
  'chevron.left': 'chevron_left',
  'chevron.up.chevron.down': 'unfold_more',
  'doc.text': 'description',
  'line.3.horizontal.decrease': 'filter_list',
  'trash': 'delete',
  'xmark.circle.fill': 'cancel',
} as const satisfies Partial<Record<AppleSymbol, AndroidSymbol>>;

/** A symbol both platforms have. */
export type SFSymbol = keyof typeof MATERIAL_SYMBOLS;
