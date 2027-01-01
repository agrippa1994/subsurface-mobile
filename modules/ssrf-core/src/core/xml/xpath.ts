// AI-generated (Claude)
// XPath 1.0 as the stylesheets use it, in place of libxml2's. An expression becomes closures
// once and is then evaluated as often as it takes. What the stylesheets do not use is not
// there, and is refused when the expression is compiled.

import { nextInTree, textContent, XmlDocument, XmlText } from './dom';
import type { XmlChild, XmlNode, XmlParent } from './dom';
import { formatNumber, numberToString, parseNumber, parsePicture } from './numbers';

export class XsltError extends Error {}

/** In document order, without doubles. Shared with caches: never change one. */
export type NodeSet = readonly XmlNode[];

/**
 * A result tree fragment that has nothing but text, which most are. XSLT makes a small
 * document of every variable with a body; the document is made here if somebody asks.
 */
export class TextFragment {
  private document: XmlDocument | null = null;

  constructor(readonly text: string) {}

  asNodes(): NodeSet {
    if (this.document === null) {
      this.document = new XmlDocument();
      if (this.text !== '') {
        const node = new XmlText(this.text);
        node.parent = this.document;
        this.document.children.push(node);
      }
    }
    return [this.document];
  }
}

export type Value = number | string | boolean | NodeSet | TextFragment;

/** What one run of a stylesheet keeps for its expressions. */
export class Run {
  /** The value of a global variable, by its slot. Set by the stylesheet. */
  global: (slot: number) => Value = () => '';
  /** Nodes of the source by the value of an `xsl:key`. Set by the stylesheet. */
  key: (name: string, value: string) => NodeSet = () => [];
  /** What paths from the root gave. The source does not change during a run. */
  readonly rooted = new Map<object, NodeSet>();
  /** The children of a parent a step can find, by the step. */
  readonly children = new Map<object, Map<XmlParent, readonly XmlChild[]>>();

  constructor(
    readonly source: XmlDocument,
    /** Whether there are characters that take two places in a string. */
    readonly hasSurrogates: boolean,
  ) {}
}

/** Where an expression is evaluated. */
export class Context {
  constructor(
    readonly run: Run,
    /** What current() gives: the node of the instruction, also within a predicate. */
    readonly current: XmlNode,
    /** The variables of the template by their slots. */
    readonly locals: Value[],
    public node: XmlNode,
    public position: number,
    public size: number,
  ) {}
}

type Evaluate = (context: Context) => Value;

export type Expression = {
  evaluate: Evaluate;
  type: 'number' | 'string' | 'boolean' | 'nodes' | 'any';
  /** Whether it needs nothing but the context node: no variable, no current(). */
  isFree: boolean;
  /** Whether it asks for position() or last() of its own context. */
  isPositional: boolean;
  /** What it always is, for a number in the text. */
  number?: number;
};

/** What the stylesheet knows that an expression is in. */
export type Scope = {
  /** The namespace of a prefix, undefined if there is none. */
  namespaceOf(prefix: string): string | undefined;
  /** How to get a variable, undefined if nothing binds it. */
  variable(name: string): Evaluate | undefined;
};

// Conversions.

export function toText(value: Value): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return numberToString(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof TextFragment) return value.text;
  return value.length === 0 ? '' : textContent(value[0]);
}

export function toNumber(value: Value): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return parseNumber(toText(value));
}

export function toBoolean(value: Value): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  if (value instanceof TextFragment) return true;
  return value.length > 0;
}

export function toNodes(value: Value): NodeSet {
  if (value instanceof TextFragment) return value.asNodes();
  if (typeof value !== 'object') throw new XsltError('A path starts at something without nodes');
  return value;
}

// Comparisons.

type Comparison = '=' | '!=' | '<' | '<=' | '>' | '>=';

function compareNumbers(operator: Comparison, a: number, b: number): boolean {
  switch (operator) {
    case '=':
      return a === b;
    case '!=':
      return a !== b;
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    case '>=':
      return a >= b;
  }
}

const MIRRORED: Record<Comparison, Comparison> = {
  '=': '=',
  '!=': '!=',
  '<': '>',
  '<=': '>=',
  '>': '<',
  '>=': '<=',
};

function isNodeSet(value: Value): value is NodeSet {
  return Array.isArray(value);
}

function compare(operator: Comparison, a: Value, b: Value): boolean {
  if (isNodeSet(a)) return compareNodes(operator, a, b);
  if (isNodeSet(b)) return compareNodes(MIRRORED[operator], b, a);
  if (operator === '=' || operator === '!=') {
    let isSame: boolean;
    if (typeof a === 'boolean' || typeof b === 'boolean') isSame = toBoolean(a) === toBoolean(b);
    else if (typeof a === 'number' || typeof b === 'number') isSame = toNumber(a) === toNumber(b);
    else isSame = toText(a) === toText(b);
    return isSame === (operator === '=');
  }
  return compareNumbers(operator, toNumber(a), toNumber(b));
}

/** Whether there is a node for which it is true. */
function compareNodes(operator: Comparison, nodes: NodeSet, other: Value): boolean {
  if (typeof other === 'boolean') {
    return compareNumbers(operator, nodes.length > 0 ? 1 : 0, other ? 1 : 0);
  }
  const isEquality = operator === '=' || operator === '!=';
  if (isNodeSet(other)) {
    const texts = other.map(textContent);
    for (const node of nodes) {
      const text = textContent(node);
      for (const otherText of texts) {
        if (isEquality) {
          if ((text === otherText) === (operator === '=')) return true;
        } else if (compareNumbers(operator, parseNumber(text), parseNumber(otherText))) {
          return true;
        }
      }
    }
    return false;
  }
  if (isEquality && typeof other !== 'number') {
    const text = toText(other);
    for (const node of nodes) if ((textContent(node) === text) === (operator === '=')) return true;
    return false;
  }
  const number = toNumber(other);
  for (const node of nodes) {
    if (compareNumbers(operator, parseNumber(textContent(node)), number)) return true;
  }
  return false;
}

// Tokens.

type Token = {
  kind: 'number' | 'string' | 'name' | 'operator' | 'end';
  text: string;
};

const TOKEN =
  /\s*(?:([0-9]+(?:\.[0-9]*)?|\.[0-9]+)|"([^"]*)"|'([^']*)'|(\/\/|::|\.\.|!=|<=|>=|[()[\]@,.$/|+\-=<>*])|((?:[A-Za-z_\u0080-\uffff][\w.\u0080-\uffff-]*:(?!:))?[A-Za-z_\u0080-\uffff][\w.\u0080-\uffff-]*(?::\*)?))/y;

function tokensOf(source: string): Token[] {
  const tokens: Token[] = [];
  const end = source.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (match === null) throw new XsltError(`Cannot read '${source}' at ${at}`);
    if (match[1] !== undefined) tokens.push({ kind: 'number', text: match[1] });
    else if (match[4] !== undefined) tokens.push({ kind: 'operator', text: match[4] });
    else if (match[5] !== undefined) tokens.push({ kind: 'name', text: match[5] });
    else tokens.push({ kind: 'string', text: match[2] ?? match[3] });
  }
  tokens.push({ kind: 'end', text: '' });
  return tokens;
}

// Steps.

const AXES = [
  'ancestor',
  'ancestor-or-self',
  'attribute',
  'child',
  'descendant',
  'descendant-or-self',
  'following-sibling',
  'parent',
  'preceding-sibling',
  'self',
] as const;
type Axis = (typeof AXES)[number];

const REVERSE_AXES: readonly Axis[] = ['ancestor', 'ancestor-or-self', 'preceding-sibling'];

/** What a step asks of a node: its name, or null for any, and its kind. */
type NodeTest = {
  name: string | null;
  /** Null for any namespace. */
  uri: string | null;
  kind: 'named' | 'text' | 'node';
};

type Step = {
  axis: Axis;
  test: NodeTest;
  predicates: Expression[];
};

function passes(test: NodeTest, node: XmlNode): boolean {
  if (test.kind === 'node') return true;
  if (test.kind === 'text') return node.type === 'text';
  return (
    (node.type === 'element' || node.type === 'attribute') &&
    (test.name === null || node.name === test.name) &&
    (test.uri === null || node.uri === test.uri)
  );
}

/** Whether a predicate can depend on where among the others a node is. */
function dependsOnPlace(predicate: Expression): boolean {
  return predicate.isPositional || predicate.type === 'number' || predicate.type === 'any';
}

/** Whether it holds, in `inner`, whose node, position and size are set. */
function holds(predicate: Expression, inner: Context): boolean {
  const value = predicate.evaluate(inner);
  return typeof value === 'number' ? value === inner.position : toBoolean(value);
}

function filter(nodes: readonly XmlNode[], predicate: Expression, context: Context): XmlNode[] {
  if (predicate.number !== undefined) {
    const node = nodes[predicate.number - 1];
    return node === undefined ? [] : [node];
  }
  const inner = new Context(context.run, context.current, context.locals, context.node, 0, 0);
  inner.size = nodes.length;
  const kept: XmlNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    inner.node = nodes[i];
    inner.position = i + 1;
    if (holds(predicate, inner)) kept.push(nodes[i]);
  }
  return kept;
}

/** The nodes of `step` from `node`, in the order of the axis, before the predicates. */
function alongAxis(step: Step, node: XmlNode): XmlNode[] {
  const { test } = step;
  const found: XmlNode[] = [];
  switch (step.axis) {
    case 'child':
      if (node.type === 'element' || node.type === 'document') {
        for (const child of node.children) if (passes(test, child)) found.push(child);
      }
      break;
    case 'attribute':
      if (node.type === 'element') {
        for (const attribute of node.attributes) if (passes(test, attribute)) found.push(attribute);
      }
      break;
    case 'self':
      if (passes(test, node)) found.push(node);
      break;
    case 'parent':
      if (node.parent !== null && passes(test, node.parent)) found.push(node.parent);
      break;
    case 'ancestor':
    case 'ancestor-or-self': {
      let at: XmlNode | null = step.axis === 'ancestor' ? node.parent : node;
      for (; at !== null; at = at.parent) if (passes(test, at)) found.push(at);
      break;
    }
    case 'descendant-or-self':
    case 'descendant': {
      if (step.axis === 'descendant-or-self' && passes(test, node)) found.push(node);
      if (node.type !== 'element' && node.type !== 'document') break;
      let at: XmlChild | null = node.children[0] ?? null;
      for (; at !== null; at = nextInTree(at, node)) if (passes(test, at)) found.push(at);
      break;
    }
    case 'following-sibling':
    case 'preceding-sibling':
      // See siblingsOf().
      break;
  }
  return found;
}

/**
 * The children of `parent` that pass the test of `step` and its own predicates. Stylesheets
 * look for them from every sample, so they are found once.
 */
function childrenOf(step: Step, parent: XmlParent, context: Context): readonly XmlChild[] {
  let byParent = context.run.children.get(step);
  if (byParent === undefined) {
    byParent = new Map();
    context.run.children.set(step, byParent);
  }
  let found = byParent.get(parent);
  if (found === undefined) {
    let nodes: XmlNode[] = parent.children.filter((child) => passes(step.test, child));
    for (const predicate of ownPredicates(step)) nodes = filter(nodes, predicate, context);
    found = nodes as XmlChild[];
    byParent.set(parent, found);
  }
  return found;
}

/**
 * The siblings before or after `node`, in document order. With a `place` it is only the one
 * that is there along the axis, counted from 1.
 */
function siblingsOf(
  step: Step,
  node: XmlNode,
  context: Context,
  place: number | undefined,
): XmlChild[] {
  if (node.type === 'attribute' || node.parent === null) return [];
  const all = childrenOf(step, node.parent, context);
  // The first of them that is not before `node`.
  let low = 0;
  let high = all.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (all[middle].index < node.index) low = middle + 1;
    else high = middle;
  }
  const isBefore = step.axis === 'preceding-sibling';
  const start = isBefore ? 0 : all[low] === node ? low + 1 : low;
  const end = isBefore ? low : all.length;
  if (place === undefined) return all.slice(start, end);
  const at = isBefore ? end - place : start + place - 1;
  return at >= start && at < end ? [all[at]] : [];
}

/** The predicates at the start that say the same of a node from wherever it is reached. */
function ownPredicates(step: Step): Expression[] {
  const end = step.predicates.findIndex((p) => !p.isFree || dependsOnPlace(p));
  return end < 0 ? step.predicates : step.predicates.slice(0, end);
}

/** With fewer children than this, looking at them is faster than remembering the result. */
const MANY_CHILDREN = 32;

/** The nodes of `step` from `node`, in document order. */
function takeStep(step: Step, node: XmlNode, context: Context): NodeSet {
  const isReverse = REVERSE_AXES.includes(step.axis);
  let nodes: XmlNode[];
  let { predicates } = step;
  if (step.axis === 'following-sibling' || step.axis === 'preceding-sibling') {
    predicates = predicates.slice(ownPredicates(step).length);
    const place = predicates[0]?.number;
    nodes = siblingsOf(step, node, context, place);
    if (place !== undefined) predicates = predicates.slice(1);
    if (isReverse && predicates.length > 0) nodes.reverse();
  } else if (
    step.axis === 'child' &&
    (node.type === 'element' || node.type === 'document') &&
    node.children.length >= MANY_CHILDREN
  ) {
    predicates = predicates.slice(ownPredicates(step).length);
    nodes = childrenOf(step, node, context).slice();
  } else {
    nodes = alongAxis(step, node);
  }
  for (const predicate of predicates) {
    if (nodes.length === 0) return nodes;
    nodes = filter(nodes, predicate, context);
  }
  const isReversed =
    isReverse && (step.axis !== 'preceding-sibling' || predicates.length > 0) && nodes.length > 1;
  return isReversed ? nodes.reverse() : nodes;
}

/** In document order and without doubles. Changes `nodes`. */
function inDocumentOrder(nodes: XmlNode[]): XmlNode[] {
  let isOrdered = true;
  for (let i = 1; i < nodes.length && isOrdered; i++) {
    isOrdered = nodes[i - 1].order < nodes[i].order;
  }
  if (isOrdered) return nodes;
  nodes.sort((a, b) => a.order - b.order);
  return nodes.filter((node, i) => i === 0 || node !== nodes[i - 1]);
}

function takeSteps(steps: readonly Step[], from: NodeSet, context: Context): NodeSet {
  let nodes = from;
  for (const step of steps) {
    if (nodes.length === 0) return nodes;
    if (nodes.length === 1) {
      nodes = takeStep(step, nodes[0], context);
      continue;
    }
    const all: XmlNode[] = [];
    for (const node of nodes) for (const found of takeStep(step, node, context)) all.push(found);
    nodes = inDocumentOrder(all);
  }
  return nodes;
}

function rootOf(node: XmlNode): XmlNode {
  let at = node;
  while (at.parent !== null) at = at.parent;
  return at;
}

/** A path from the root of the document the context node is in. */
function rootedPath(steps: readonly Step[]): Evaluate {
  const firstBound = steps.findIndex((step) => step.predicates.some((p) => !p.isFree));
  const fixed = firstBound < 0 ? steps : steps.slice(0, firstBound);
  const rest = steps.slice(fixed.length);
  return (context) => {
    const root = rootOf(context.node);
    if (root !== context.run.source) return takeSteps(steps, [root], context);
    let nodes = context.run.rooted.get(steps);
    if (nodes === undefined) {
      nodes = takeSteps(fixed, [root], context);
      context.run.rooted.set(steps, nodes);
    }
    return rest.length === 0 ? nodes : takeSteps(rest, nodes, context);
  };
}

/** A path from the context node. */
function relativePath(steps: readonly Step[]): Evaluate {
  if (steps.length === 1 && steps[0].predicates.length === 0) {
    const [step] = steps;
    return (context) => takeStep(step, context.node, context);
  }
  return (context) => takeSteps(steps, [context.node], context);
}

// Functions.

type XPathFunction = {
  /** How many arguments it takes, least and most. */
  arguments: [number, number];
  type: Expression['type'];
  isPositional?: boolean;
  isBound?: boolean;
  call(context: Context, values: Value[]): Value;
};

function firstNode(context: Context, values: Value[]): XmlNode | undefined {
  return values.length === 0 ? context.node : toNodes(values[0])[0];
}

function qualifiedName(node: XmlNode | undefined): string {
  if (node === undefined || (node.type !== 'element' && node.type !== 'attribute')) return '';
  return node.prefix === '' ? node.name : `${node.prefix}:${node.name}`;
}

/** The place in a string of the character after the first `count`. */
function offsetOf(text: string, count: number, hasSurrogates: boolean): number {
  if (!hasSurrogates) return Math.min(count, text.length);
  let at = 0;
  for (let i = 0; i < count && at < text.length; i++) {
    const code = text.charCodeAt(at);
    at += code >= 0xd800 && code < 0xdc00 ? 2 : 1;
  }
  return at;
}

function substring(context: Context, text: string, from: number, count: number): string {
  const first = Math.round(from);
  const end = count === Infinity ? Infinity : first + Math.round(count);
  const start = Math.max(first, 1);
  // Not the other way around, so that NaN gives nothing.
  if (!(end > start)) return '';
  const { hasSurrogates } = context.run;
  const at = offsetOf(text, start - 1, hasSurrogates);
  if (end === Infinity) return text.slice(at);
  return text.slice(
    at,
    at + offsetOf(text.slice(at, at + 2 * (end - start)), end - start, hasSurrogates),
  );
}

function translate(text: string, from: string, to: string): string {
  let out = '';
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const place = from.indexOf(text[i]);
    if (place < 0) continue;
    out += text.slice(start, i) + (to[place] ?? '');
    start = i + 1;
  }
  return start === 0 ? text : out + text.slice(start);
}

function formattedNumber(value: number, pattern: string): string {
  const picture = parsePicture(pattern);
  if (picture === null) throw new XsltError(`format-number() with '${pattern}' is not supported`);
  return formatNumber(value, picture);
}

const FUNCTIONS: Record<string, XPathFunction> = {
  boolean: { arguments: [1, 1], type: 'boolean', call: (_, [value]) => toBoolean(value) },
  concat: {
    arguments: [2, Infinity],
    type: 'string',
    call(_, values) {
      let out = '';
      for (const value of values) out += toText(value);
      return out;
    },
  },
  contains: {
    arguments: [2, 2],
    type: 'boolean',
    call: (_, [text, part]) => toText(text).includes(toText(part)),
  },
  count: { arguments: [1, 1], type: 'number', call: (_, [nodes]) => toNodes(nodes).length },
  current: {
    arguments: [0, 0],
    type: 'nodes',
    isBound: true,
    call: (context) => [context.current],
  },
  false: { arguments: [0, 0], type: 'boolean', call: () => false },
  floor: { arguments: [1, 1], type: 'number', call: (_, [value]) => Math.floor(toNumber(value)) },
  'format-number': {
    arguments: [2, 2],
    type: 'string',
    call: (_, [value, pattern]) => formattedNumber(toNumber(value), toText(pattern)),
  },
  'generate-id': {
    arguments: [0, 1],
    type: 'string',
    call(context, values) {
      const node = firstNode(context, values);
      return node === undefined ? '' : `id${node.order}`;
    },
  },
  key: {
    arguments: [2, 2],
    type: 'nodes',
    call(context, [name, value]) {
      if (isNodeSet(value)) throw new XsltError('key() with nodes is not supported');
      return context.run.key(toText(name), toText(value));
    },
  },
  last: { arguments: [0, 0], type: 'number', isPositional: true, call: (context) => context.size },
  'local-name': {
    arguments: [0, 1],
    type: 'string',
    call(context, values) {
      const node = firstNode(context, values);
      return node?.type === 'element' || node?.type === 'attribute' ? node.name : '';
    },
  },
  name: {
    arguments: [0, 1],
    type: 'string',
    call: (context, values) => qualifiedName(firstNode(context, values)),
  },
  'normalize-space': {
    arguments: [0, 1],
    type: 'string',
    call(context, values) {
      const text = values.length === 0 ? textContent(context.node) : toText(values[0]);
      return text.replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '');
    },
  },
  not: { arguments: [1, 1], type: 'boolean', call: (_, [value]) => !toBoolean(value) },
  number: {
    arguments: [0, 1],
    type: 'number',
    call: (context, values) =>
      values.length === 0 ? parseNumber(textContent(context.node)) : toNumber(values[0]),
  },
  position: {
    arguments: [0, 0],
    type: 'number',
    isPositional: true,
    call: (context) => context.position,
  },
  round: { arguments: [1, 1], type: 'number', call: (_, [value]) => Math.round(toNumber(value)) },
  'starts-with': {
    arguments: [2, 2],
    type: 'boolean',
    call: (_, [text, part]) => toText(text).startsWith(toText(part)),
  },
  string: {
    arguments: [0, 1],
    type: 'string',
    call: (context, values) =>
      values.length === 0 ? textContent(context.node) : toText(values[0]),
  },
  'string-length': {
    arguments: [0, 1],
    type: 'number',
    call(context, values) {
      const text = values.length === 0 ? textContent(context.node) : toText(values[0]);
      if (!context.run.hasSurrogates) return text.length;
      return Array.from(text).length;
    },
  },
  substring: {
    arguments: [2, 3],
    type: 'string',
    call: (context, [text, from, count]) =>
      substring(
        context,
        toText(text),
        toNumber(from),
        count === undefined ? Infinity : toNumber(count),
      ),
  },
  'substring-after': {
    arguments: [2, 2],
    type: 'string',
    call(_, values) {
      const text = toText(values[0]);
      const part = toText(values[1]);
      const at = text.indexOf(part);
      return at < 0 ? '' : text.slice(at + part.length);
    },
  },
  'substring-before': {
    arguments: [2, 2],
    type: 'string',
    call(_, values) {
      const text = toText(values[0]);
      const at = text.indexOf(toText(values[1]));
      return at < 0 ? '' : text.slice(0, at);
    },
  },
  sum: {
    arguments: [1, 1],
    type: 'number',
    call(_, [nodes]) {
      let sum = 0;
      for (const node of toNodes(nodes)) sum += parseNumber(textContent(node));
      return sum;
    },
  },
  translate: {
    arguments: [3, 3],
    type: 'string',
    call: (_, [text, from, to]) => translate(toText(text), toText(from), toText(to)),
  },
  true: { arguments: [0, 0], type: 'boolean', call: () => true },
};

/** Functions in a namespace of their own. */
const EXTENSIONS: Record<string, XPathFunction> = {
  'http://www.jclark.com/xt node-set': {
    arguments: [1, 1],
    type: 'nodes',
    call: (_, [value]) => toNodes(value),
  },
};

// The parser.

const OPERATORS_BY_RANK: readonly (readonly string[])[] = [
  ['or'],
  ['and'],
  ['=', '!='],
  ['<', '<=', '>', '>='],
  ['+', '-'],
  ['*', 'div', 'mod'],
];

const ARITHMETIC: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  div: (a, b) => a / b,
  mod: (a, b) => a % b,
};

class Parser {
  private readonly tokens: Token[];
  private at = 0;

  constructor(
    private readonly source: string,
    private readonly scope: Scope,
  ) {
    this.tokens = tokensOf(source);
  }

  parse(): Expression {
    const expression = this.binary(0);
    if (this.token.kind !== 'end') this.refuse();
    return expression;
  }

  private get token(): Token {
    return this.tokens[this.at];
  }

  private refuse(reason?: string): never {
    const near = this.token.kind === 'end' ? 'its end' : `'${this.token.text}'`;
    throw new XsltError(`'${this.source}': ${reason ?? `unexpected ${near}`}`);
  }

  private accept(operator: string): boolean {
    if (this.token.kind !== 'operator' || this.token.text !== operator) return false;
    this.at++;
    return true;
  }

  private expect(operator: string): void {
    if (!this.accept(operator)) this.refuse();
  }

  private binary(rank: number): Expression {
    if (rank === OPERATORS_BY_RANK.length) return this.unary();
    let left = this.binary(rank + 1);
    // After an operand a name or '*' is an operator.
    while (
      (this.token.kind === 'operator' || this.token.kind === 'name') &&
      OPERATORS_BY_RANK[rank].includes(this.token.text)
    ) {
      const operator = this.token.text;
      this.at++;
      left = combine(operator, left, this.binary(rank + 1));
    }
    return left;
  }

  private unary(): Expression {
    if (!this.accept('-')) return this.union();
    const operand = this.unary();
    return {
      ...dependenciesOf([operand]),
      type: 'number',
      evaluate: (context) => -toNumber(operand.evaluate(context)),
    };
  }

  private union(): Expression {
    const first = this.path();
    if (this.token.text !== '|' || this.token.kind !== 'operator') return first;
    const members = [first];
    while (this.accept('|')) members.push(this.path());
    return {
      ...dependenciesOf(members),
      type: 'nodes',
      evaluate(context) {
        let all: XmlNode[] | null = null;
        let only: NodeSet = [];
        for (const member of members) {
          const nodes = toNodes(member.evaluate(context));
          if (nodes.length === 0) continue;
          if (only.length === 0) {
            only = nodes;
          } else {
            all ??= only.slice();
            for (const node of nodes) all.push(node);
          }
        }
        return all === null ? only : inDocumentOrder(all);
      },
    };
  }

  private path(): Expression {
    const { token } = this;
    const isCall =
      token.kind === 'name' &&
      this.tokens[this.at + 1].text === '(' &&
      this.tokens[this.at + 1].kind === 'operator' &&
      token.text !== 'text' &&
      token.text !== 'node';
    const isPrimary =
      isCall ||
      token.kind === 'number' ||
      token.kind === 'string' ||
      (token.kind === 'operator' && (token.text === '$' || token.text === '('));
    if (!isPrimary) return this.locationPath();

    let primary = this.primary();
    while (this.accept('[')) primary = filtered(primary, this.predicate());
    const steps = this.followingSteps();
    if (steps.length === 0) return primary;
    const start = primary;
    return {
      ...dependenciesOf([start]),
      isFree: start.isFree && areFree(steps),
      type: 'nodes',
      evaluate: (context) => takeSteps(steps, toNodes(start.evaluate(context)), context),
    };
  }

  /** What comes after a path's start: steps, each behind '/' or '//'. */
  private followingSteps(): Step[] {
    const steps: Step[] = [];
    for (;;) {
      if (this.accept('//')) this.stepAnywhere(steps);
      else if (this.accept('/')) steps.push(this.step());
      else return steps;
    }
  }

  /** '//x' is every x below, unless a place among its siblings is asked for. */
  private stepAnywhere(steps: Step[]): void {
    const step = this.step();
    if (step.axis === 'child' && !step.predicates.some(dependsOnPlace)) {
      steps.push({ ...step, axis: 'descendant' });
    } else {
      const test: NodeTest = { kind: 'node', name: null, uri: null };
      steps.push({ axis: 'descendant-or-self', test, predicates: [] }, step);
    }
  }

  private locationPath(): Expression {
    const steps: Step[] = [];
    let isRooted = true;
    if (this.accept('//')) {
      this.stepAnywhere(steps);
    } else if (this.accept('/')) {
      if (this.startsStep()) steps.push(this.step());
    } else {
      isRooted = false;
      steps.push(this.step());
    }
    steps.push(...this.followingSteps());
    return {
      type: 'nodes',
      isFree: areFree(steps),
      isPositional: false,
      evaluate: isRooted ? rootedPath(steps) : relativePath(steps),
    };
  }

  private startsStep(): boolean {
    const { kind, text } = this.token;
    return kind === 'name' || (kind === 'operator' && ['.', '..', '@', '*'].includes(text));
  }

  private step(): Step {
    const any: NodeTest = { kind: 'node', name: null, uri: null };
    if (this.accept('.')) return { axis: 'self', test: any, predicates: [] };
    if (this.accept('..')) return { axis: 'parent', test: any, predicates: [] };
    let axis: Axis = 'child';
    if (this.accept('@')) {
      axis = 'attribute';
    } else if (this.token.kind === 'name' && this.tokens[this.at + 1].text === '::') {
      const known = AXES.find((name) => name === this.token.text);
      if (known === undefined) this.refuse(`the axis ${this.token.text} is not supported`);
      axis = known;
      this.at += 2;
    }
    const test = this.nodeTest(axis);
    const predicates: Expression[] = [];
    while (this.accept('[')) predicates.push(this.predicate());
    return { axis, test, predicates };
  }

  private nodeTest(axis: Axis): NodeTest {
    if (this.accept('*')) return { kind: 'named', name: null, uri: null };
    const { kind, text } = this.token;
    if (kind !== 'name') this.refuse();
    this.at++;
    if (this.accept('(')) {
      if (text !== 'text' && text !== 'node') this.refuse(`${text}() is not supported in a path`);
      this.expect(')');
      return { kind: text, name: null, uri: null };
    }
    const [prefix, name] = text.includes(':') ? text.split(':') : ['', text];
    if (prefix === '') return { kind: 'named', name, uri: '' };
    const uri = this.scope.namespaceOf(prefix);
    if (uri === undefined) this.refuse(`no namespace for ${prefix}`);
    return { kind: 'named', name: name === '*' ? null : name, uri };
  }

  private predicate(): Expression {
    const expression = this.binary(0);
    this.expect(']');
    return expression;
  }

  private primary(): Expression {
    const { kind, text } = this.token;
    this.at++;
    if (kind === 'number') {
      const number = parseNumber(text);
      return { ...constant(number, 'number'), number };
    }
    if (kind === 'string') return constant(text, 'string');
    if (kind === 'name') return this.call(text);
    if (text === '(') {
      const inner = this.binary(0);
      this.expect(')');
      return inner;
    }
    const name = this.token.text;
    if (this.token.kind !== 'name') this.refuse();
    this.at++;
    const evaluate =
      this.scope.variable(name) ??
      (() => {
        // Only when it is asked for: av1.xslt has a template with such a mistake.
        throw new XsltError(`Variable $${name} is not defined`);
      });
    return { type: 'any', isFree: false, isPositional: false, evaluate };
  }

  private call(name: string): Expression {
    const colon = name.indexOf(':');
    const uri = colon < 0 ? '' : this.scope.namespaceOf(name.slice(0, colon));
    const table = colon < 0 ? FUNCTIONS : EXTENSIONS;
    const key = colon < 0 ? name : `${uri} ${name.slice(colon + 1)}`;
    if (!Object.hasOwn(table, key)) this.refuse(`the function ${name}() is not supported`);
    const definition = table[key];

    this.expect('(');
    const values: Expression[] = [];
    if (!this.accept(')')) {
      do values.push(this.binary(0));
      while (this.accept(','));
      this.expect(')');
    }
    const [least, most] = definition.arguments;
    if (values.length < least || values.length > most) this.refuse(`${name}() has other arguments`);
    const dependencies = dependenciesOf(values);
    return {
      type: definition.type,
      isFree: dependencies.isFree && definition.isBound !== true,
      isPositional: dependencies.isPositional || definition.isPositional === true,
      evaluate(context) {
        const given: Value[] = [];
        for (const value of values) given.push(value.evaluate(context));
        return definition.call(context, given);
      },
    };
  }
}

function constant(value: Value, type: Expression['type']): Expression {
  return { type, isFree: true, isPositional: false, evaluate: () => value };
}

function dependenciesOf(parts: readonly Expression[]): {
  isFree: boolean;
  isPositional: boolean;
} {
  return {
    isFree: parts.every((part) => part.isFree),
    isPositional: parts.some((part) => part.isPositional),
  };
}

function areFree(steps: readonly Step[]): boolean {
  return steps.every((step) => step.predicates.every((predicate) => predicate.isFree));
}

function filtered(primary: Expression, predicate: Expression): Expression {
  return {
    type: 'nodes',
    isFree: primary.isFree && predicate.isFree,
    isPositional: primary.isPositional,
    evaluate: (context) => filter(toNodes(primary.evaluate(context)), predicate, context),
  };
}

function combine(operator: string, left: Expression, right: Expression): Expression {
  const dependencies = dependenciesOf([left, right]);
  const a = left.evaluate;
  const b = right.evaluate;
  if (operator === 'or') {
    return {
      ...dependencies,
      type: 'boolean',
      evaluate: (context) => toBoolean(a(context)) || toBoolean(b(context)),
    };
  }
  if (operator === 'and') {
    return {
      ...dependencies,
      type: 'boolean',
      evaluate: (context) => toBoolean(a(context)) && toBoolean(b(context)),
    };
  }
  if (Object.hasOwn(ARITHMETIC, operator)) {
    const calculate = ARITHMETIC[operator];
    return {
      ...dependencies,
      type: 'number',
      evaluate: (context) => calculate(toNumber(a(context)), toNumber(b(context))),
    };
  }
  const comparison = operator as Comparison;
  return {
    ...dependencies,
    type: 'boolean',
    evaluate: (context) => compare(comparison, a(context), b(context)),
  };
}

export function compileXPath(source: string, scope: Scope): Expression {
  return new Parser(source, scope).parse();
}

// Patterns, as `match` has them.

/** Names up to the root: 'a/b', '/a/b', '/' or '*'. */
export type Pattern = {
  /** From the node outward. */
  names: (string | null)[];
  uris: string[];
  isRooted: boolean;
  priority: number;
};

export function compilePattern(source: string, scope: Scope): Pattern[] {
  return source.split('|').map((text) => {
    const trimmed = text.trim();
    const isRooted = trimmed.startsWith('/');
    const names: (string | null)[] = [];
    const uris: string[] = [];
    for (const part of trimmed === '/' ? [] : trimmed.slice(isRooted ? 1 : 0).split('/')) {
      const match = /^(?:([\w.-]+):)?([\w.-]+)$|^\*$/.exec(part);
      if (match === null) throw new XsltError(`The pattern '${source}' is not supported`);
      const uri = match[1] === undefined ? '' : scope.namespaceOf(match[1]);
      if (uri === undefined) throw new XsltError(`'${source}': no namespace for ${match[1]}`);
      names.unshift(match[2] ?? null);
      uris.unshift(uri);
    }
    const isSimple = names.length === 1 && !isRooted;
    const priority = !isSimple ? 0.5 : names[0] === null ? -0.5 : 0;
    return { names, uris, isRooted, priority };
  });
}

export function matchesPattern(pattern: Pattern, node: XmlNode): boolean {
  let at: XmlNode | null = node;
  for (let i = 0; i < pattern.names.length; i++) {
    if (at === null || at.type !== 'element') return false;
    const name = pattern.names[i];
    if (name !== null && (at.name !== name || at.uri !== pattern.uris[i])) return false;
    at = at.parent;
  }
  return !pattern.isRooted || at?.type === 'document';
}
