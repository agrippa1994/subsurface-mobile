// AI-generated (Claude)
// XSLT 1.0 for the stylesheets in subsurface/xslt, in place of libxslt. They turn the
// logbooks of other programs into ours (test_xslt_transforms() in core/parse-xml.cpp) and
// ours into CSV. What these stylesheets use is here; anything else in a stylesheet is an
// error when it is compiled.
//
// The stylesheets loop by templates that call themselves, once for a line of a table or a
// character of a field. So a template is not a JavaScript call: what is left to do stands on
// a stack of our own, and a call at the end of a template takes the template's place there.
// Within one template the JavaScript stack is as deep as its elements are nested.

import { compareStrings } from '../numeric';
import { runSteps, type Steps } from '../steps';
import {
  appendChild,
  attributeOf,
  nextInTree,
  readDocument,
  rootElement,
  stripBlankText,
  textContent,
  XmlAttribute,
  XmlDocument,
  XmlElement,
  XmlText,
  type XmlChild,
  type XmlNode,
  type XmlParent,
} from './dom';
import { isBlank } from './reader';
import { STYLESHEETS } from './stylesheets.generated';
import {
  compilePattern,
  compileXPath,
  Context,
  matchesPattern,
  Run,
  TextFragment,
  toBoolean,
  toNodes,
  toNumber,
  toText,
  XsltError,
  type Expression,
  type Pattern,
  type Scope,
  type Value,
} from './xpath';

export { XsltError } from './xpath';

const XSL_URI = 'http://www.w3.org/1999/XSL/Transform';

/** How many templates can be within one another. A stylesheet that gets there never ends. */
const MAX_DEPTH = 100_000;

/** How many tasks are done between two yields. */
const TASKS_PER_STEP = 256;

/** The values of a caller's `xsl:with-param`. */
type Arguments = { names: readonly string[]; values: Value[] };

const NO_ARGUMENTS: Arguments = { names: [], values: [] };

// Where the result goes.

interface Output {
  text(value: string): void;
  open(name: string, prefix: string, uri: string): void;
  attribute(name: string, value: string): void;
  close(): void;
  /** What it has become, as the value of a variable. */
  value(): Value;
}

/** The result as a tree: of a whole stylesheet, or of a variable with elements in it. */
class TreeOutput implements Output {
  readonly document = new XmlDocument();
  private current: XmlParent = this.document;
  private pending = '';

  text(value: string): void {
    this.pending += value;
  }

  open(name: string, prefix: string, uri: string): void {
    this.endText();
    const element = new XmlElement(name, prefix, uri);
    appendChild(this.current, element);
    this.current = element;
  }

  /** One that comes after the element's content is left out. libxslt gives up there. */
  attribute(name: string, value: string): void {
    const element = this.current;
    if (element.type !== 'element' || this.pending !== '' || element.children.length > 0) return;
    const known = element.attributes.find((attribute) => attribute.name === name);
    if (known !== undefined) known.value = value;
    else element.attributes.push(new XmlAttribute(element, name, '', '', value));
  }

  close(): void {
    this.endText();
    this.current = this.current.parent ?? this.document;
  }

  value(): Value {
    if (this.document.children.length === 0) return new TextFragment(this.pending);
    return [this.finish()];
  }

  finish(): XmlDocument {
    this.endText();
    return this.document;
  }

  private endText(): void {
    if (this.pending === '') return;
    appendChild(this.current, new XmlText(this.pending));
    this.pending = '';
  }
}

/** The result as text: of `method="text"`, or of an attribute. Tags leave no trace. */
class TextOutput implements Output {
  private readonly parts: string[] = [];

  text(value: string): void {
    if (value !== '') this.parts.push(value);
  }

  open(): void {}
  attribute(): void {}
  close(): void {}

  value(): Value {
    return new TextFragment(this.finish());
  }

  finish(): string {
    return this.parts.join('');
  }
}

// The stack.

/** Something to do. It stays on the stack until it takes itself off. */
interface Task {
  /** Does a bit of it. */
  step(tasks: Task[]): void;
}

/** Does `action` when everything above it is done. */
class After implements Task {
  constructor(private readonly action: (tasks: Task[]) => void) {}

  step(tasks: Task[]): void {
    tasks.pop();
    this.action(tasks);
  }
}

/** Where instructions run: what they see, and where their result goes. */
class Frame implements Task {
  private next = 0;

  constructor(
    private readonly body: readonly Instruction[],
    readonly context: Context,
    readonly output: Output,
    /** For the `xsl:param` of a template. */
    readonly given: Arguments,
    readonly depth: number,
  ) {}

  step(tasks: Task[]): void {
    const instruction = this.body[this.next++];
    // Off the stack before its last instruction, so that recursion there costs nothing.
    if (this.next >= this.body.length) tasks.pop();
    instruction.execute(this, tasks);
  }

  /** Runs `body` in the same place, with its result to `output`. */
  enter(body: readonly Instruction[], tasks: Task[], output: Output = this.output): void {
    if (body.length === 0) return;
    tasks.push(new Frame(body, this.context, output, this.given, this.depth));
  }
}

/** Goes over nodes, for `xsl:for-each` with its body and for `xsl:apply-templates`. */
class Iteration implements Task {
  private next = 0;

  constructor(
    private readonly nodes: readonly XmlNode[],
    /** Null to look for the template of each node. */
    private readonly body: readonly Instruction[] | null,
    private readonly sheet: Stylesheet,
    private readonly outer: Context,
    private readonly output: Output,
    private readonly given: Arguments,
    private readonly depth: number,
  ) {}

  step(tasks: Task[]): void {
    const { nodes, outer, body } = this;
    if (this.next === nodes.length) {
      tasks.pop();
      return;
    }
    const node = nodes[this.next++];
    if (this.next === nodes.length) tasks.pop();

    if (body !== null) {
      const context = new Context(outer.run, node, outer.locals, node, this.next, nodes.length);
      if (body.length > 0) {
        tasks.push(new Frame(body, context, this.output, this.given, this.depth));
      }
      return;
    }
    const template = this.sheet.templateFor(node);
    if (template !== null) {
      const place = new Context(outer.run, node, [], node, this.next, nodes.length);
      enterTemplate(template, place, this.output, this.given, this.depth, tasks);
    } else if (node.type === 'text' || node.type === 'attribute') {
      this.output.text(node.value);
    } else if (node.children.length > 0) {
      tasks.push(
        new Iteration(
          node.children,
          null,
          this.sheet,
          outer,
          this.output,
          NO_ARGUMENTS,
          this.depth + 1,
        ),
      );
    }
  }
}

function enterTemplate(
  template: Template,
  place: Context,
  output: Output,
  given: Arguments,
  depth: number,
  tasks: Task[],
): void {
  if (depth >= MAX_DEPTH) throw new XsltError('The templates call one another without an end');
  if (template.body.length === 0) return;
  const locals = new Array<Value>(template.slots).fill('');
  const { node, position, size } = place;
  const context = new Context(place.run, node, locals, node, position, size);
  tasks.push(new Frame(template.body, context, output, given, depth + 1));
}

// Instructions.

abstract class Instruction {
  /**
   * Whether its result is nothing but text that text() gives at once. Most are, and then
   * neither a frame nor an output has to be made for the text of an attribute.
   */
  abstract readonly isText: boolean;

  abstract execute(frame: Frame, tasks: Task[]): void;

  text(_context: Context): string {
    throw new XsltError('Not a text');
  }
}

/** An instruction that is always a text. */
abstract class TextInstruction extends Instruction {
  readonly isText = true;

  execute(frame: Frame): void {
    frame.output.text(this.text(frame.context));
  }
}

function areTexts(body: readonly Instruction[]): boolean {
  return body.every((instruction) => instruction.isText);
}

function textOf(body: readonly Instruction[], context: Context): string {
  let out = '';
  for (const instruction of body) out += instruction.text(context);
  return out;
}

class LiteralText extends TextInstruction {
  constructor(private readonly value: string) {
    super();
  }

  text(): string {
    return this.value;
  }
}

class ValueOf extends TextInstruction {
  constructor(private readonly select: Expression) {
    super();
  }

  text(context: Context): string {
    return toText(this.select.evaluate(context));
  }
}

/** An expression, or a body whose result is the value. */
type Binding = { select: Expression | null; body: readonly Instruction[]; isText: boolean };

/** The value, when it does not take a frame to get it. */
function valueNow(binding: Binding, context: Context): Value {
  if (binding.select !== null) return binding.select.evaluate(context);
  if (binding.body.length === 0) return '';
  return new TextFragment(textOf(binding.body, context));
}

/** Gives `take` the value, now or after the tasks it takes. */
function withValue(
  binding: Binding,
  frame: Frame,
  tasks: Task[],
  take: (value: Value, tasks: Task[]) => void,
): void {
  if (binding.isText) {
    take(valueNow(binding, frame.context), tasks);
    return;
  }
  const output = new TreeOutput();
  tasks.push(new After((later) => take(output.value(), later)));
  frame.enter(binding.body, tasks, output);
}

class SetVariable extends Instruction {
  readonly isText: boolean;

  constructor(
    private readonly slot: number,
    private readonly binding: Binding,
  ) {
    super();
    this.isText = binding.isText;
  }

  execute(frame: Frame, tasks: Task[]): void {
    const { locals } = frame.context;
    withValue(this.binding, frame, tasks, (value) => {
      locals[this.slot] = value;
    });
  }

  text(context: Context): string {
    context.locals[this.slot] = valueNow(this.binding, context);
    return '';
  }
}

class TakeParameter extends Instruction {
  /** It needs the frame, which has what the caller gave. */
  readonly isText = false;

  constructor(
    private readonly name: string,
    private readonly slot: number,
    private readonly binding: Binding,
  ) {
    super();
  }

  execute(frame: Frame, tasks: Task[]): void {
    const { locals } = frame.context;
    const at = frame.given.names.indexOf(this.name);
    if (at >= 0) {
      locals[this.slot] = frame.given.values[at];
      return;
    }
    withValue(this.binding, frame, tasks, (value) => {
      locals[this.slot] = value;
    });
  }
}

type Branch = { test: Expression | null; body: readonly Instruction[] };

/** `xsl:choose`, and `xsl:if` as one with a single branch. */
class Choose extends Instruction {
  readonly isText: boolean;

  constructor(private readonly branches: readonly Branch[]) {
    super();
    this.isText = branches.every(({ body }) => areTexts(body));
  }

  execute(frame: Frame, tasks: Task[]): void {
    const body = this.chosen(frame.context);
    if (!this.isText) frame.enter(body, tasks);
    else if (body.length > 0) frame.output.text(textOf(body, frame.context));
  }

  text(context: Context): string {
    return textOf(this.chosen(context), context);
  }

  private chosen(context: Context): readonly Instruction[] {
    for (const { test, body } of this.branches) {
      if (test === null || toBoolean(test.evaluate(context))) return body;
    }
    return [];
  }
}

type SortKey = { select: Expression; isNumber: boolean; isDescending: boolean };

class ForEach extends Instruction {
  readonly isText = false;

  constructor(
    private readonly sheet: Stylesheet,
    private readonly select: Expression,
    private readonly sortKeys: readonly SortKey[],
    private readonly body: readonly Instruction[],
  ) {
    super();
  }

  execute(frame: Frame, tasks: Task[]): void {
    let nodes = toNodes(this.select.evaluate(frame.context));
    if (nodes.length === 0) return;
    if (this.sortKeys.length > 0) nodes = sorted(nodes, this.sortKeys, frame.context);
    tasks.push(
      new Iteration(
        nodes,
        this.body,
        this.sheet,
        frame.context,
        frame.output,
        frame.given,
        frame.depth,
      ),
    );
  }
}

function sorted(
  nodes: readonly XmlNode[],
  keys: readonly SortKey[],
  outer: Context,
): readonly XmlNode[] {
  const rows = nodes.map((node, i) => {
    const context = new Context(outer.run, node, outer.locals, node, i + 1, nodes.length);
    const values = keys.map(({ select, isNumber }) => {
      const value = select.evaluate(context);
      return isNumber ? toNumber(value) : toText(value);
    });
    return { node, values };
  });
  rows.sort((a, b) => {
    for (let i = 0; i < keys.length; i++) {
      const difference = compareKeys(a.values[i], b.values[i]);
      if (difference !== 0) return keys[i].isDescending ? -difference : difference;
    }
    return 0;
  });
  return rows.map(({ node }) => node);
}

/** What is not a number comes before every number. */
function compareKeys(a: number | string, b: number | string): number {
  if (typeof a === 'string' || typeof b === 'string') return compareStrings(String(a), String(b));
  if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : -1;
  if (Number.isNaN(b)) return 1;
  return a - b;
}

type Parameter = { name: string; binding: Binding };

/** What `xsl:call-template` and `xsl:apply-templates` share: the values they pass on. */
abstract class Invocation extends Instruction {
  readonly isText = false;
  private readonly names: readonly string[];
  private readonly areAllNow: boolean;

  constructor(private readonly parameters: readonly Parameter[]) {
    super();
    this.names = parameters.map(({ name }) => name);
    this.areAllNow = parameters.every(({ binding }) => binding.isText);
  }

  protected abstract invoke(given: Arguments, frame: Frame, tasks: Task[]): void;

  execute(frame: Frame, tasks: Task[]): void {
    if (this.names.length === 0) {
      this.invoke(NO_ARGUMENTS, frame, tasks);
      return;
    }
    const values: Value[] = [];
    if (!this.areAllNow) {
      this.collect(values, frame, tasks);
      return;
    }
    for (const { binding } of this.parameters) values.push(valueNow(binding, frame.context));
    this.invoke({ names: this.names, values }, frame, tasks);
  }

  private collect(values: Value[], frame: Frame, tasks: Task[]): void {
    if (values.length === this.parameters.length) {
      this.invoke({ names: this.names, values }, frame, tasks);
      return;
    }
    withValue(this.parameters[values.length].binding, frame, tasks, (value, later) => {
      values.push(value);
      this.collect(values, frame, later);
    });
  }
}

class CallTemplate extends Invocation {
  constructor(
    private readonly sheet: Stylesheet,
    private readonly name: string,
    parameters: readonly Parameter[],
  ) {
    super(parameters);
  }

  protected invoke(given: Arguments, frame: Frame, tasks: Task[]): void {
    const template = this.sheet.named.get(this.name)!;
    enterTemplate(template, frame.context, frame.output, given, frame.depth, tasks);
  }
}

class ApplyTemplates extends Invocation {
  constructor(
    private readonly sheet: Stylesheet,
    private readonly select: Expression,
    parameters: readonly Parameter[],
  ) {
    super(parameters);
  }

  protected invoke(given: Arguments, frame: Frame, tasks: Task[]): void {
    const { context, output, depth } = frame;
    const nodes = toNodes(this.select.evaluate(context));
    if (nodes.length === 0) return;
    tasks.push(new Iteration(nodes, null, this.sheet, context, output, given, depth));
  }
}

/** A text with expressions in braces, as attributes of a result element have it. */
type TextTemplate = (context: Context) => string;

class MakeAttribute extends Instruction {
  readonly isText = false;
  private readonly isTextBody: boolean;

  constructor(
    private readonly name: TextTemplate,
    private readonly body: readonly Instruction[],
  ) {
    super();
    this.isTextBody = areTexts(body);
  }

  execute(frame: Frame, tasks: Task[]): void {
    const name = this.name(frame.context);
    if (this.isTextBody) {
      frame.output.attribute(name, textOf(this.body, frame.context));
      return;
    }
    const output = new TextOutput();
    tasks.push(new After(() => frame.output.attribute(name, output.finish())));
    frame.enter(this.body, tasks, output);
  }
}

class MakeElement extends Instruction {
  readonly isText = false;

  constructor(
    private readonly element: XmlElement,
    private readonly attributes: readonly { name: string; value: TextTemplate }[],
    private readonly body: readonly Instruction[],
  ) {
    super();
  }

  execute(frame: Frame, tasks: Task[]): void {
    const { output, context } = frame;
    output.open(this.element.name, this.element.prefix, this.element.uri);
    for (const { name, value } of this.attributes) output.attribute(name, value(context));
    if (this.body.length === 0) {
      output.close();
      return;
    }
    tasks.push(new After(() => output.close()));
    frame.enter(this.body, tasks);
  }
}

class CopyOf extends Instruction {
  readonly isText = false;

  constructor(private readonly select: Expression) {
    super();
  }

  execute(frame: Frame): void {
    const value = this.select.evaluate(frame.context);
    if (typeof value !== 'object' || value instanceof TextFragment) {
      frame.output.text(toText(value));
    } else {
      for (const node of value) copyNode(node, frame.output);
    }
  }
}

function copyNode(node: XmlNode, output: Output): void {
  if (node.type === 'text') {
    output.text(node.value);
  } else if (node.type === 'attribute') {
    output.attribute(node.name, node.value);
  } else {
    if (node.type === 'element') {
      output.open(node.name, node.prefix, node.uri);
      for (const attribute of node.attributes) output.attribute(attribute.name, attribute.value);
    }
    for (const child of node.children) copyNode(child, output);
    if (node.type === 'element') output.close();
  }
}

// The stylesheet.

type Template = { body: readonly Instruction[]; slots: number };
type Rule = { pattern: Pattern; template: Template; order: number };
type Key = { patterns: readonly Pattern[]; use: Expression };
type Global = { name: string; isParameter: boolean; binding: Binding };

export class Stylesheet {
  readonly named = new Map<string, Template>();
  readonly keys = new Map<string, Key>();
  readonly globals: Global[] = [];
  isText = false;
  stripsSpace = false;
  private readonly rules: Rule[] = [];
  /** The rules a name can match, best first. */
  private readonly rulesByName = new Map<string, readonly Rule[]>();

  addRules(patterns: readonly Pattern[], template: Template): void {
    for (const pattern of patterns) {
      this.rules.push({ pattern, template, order: this.rules.length });
    }
  }

  /** Null if the built-in rule is the one. */
  templateFor(node: XmlNode): Template | null {
    if (node.type === 'text' || node.type === 'attribute') return null;
    const name = node.type === 'element' ? node.name : '/';
    let rules = this.rulesByName.get(name);
    if (rules === undefined) {
      rules = this.rules
        .filter(({ pattern: { names } }) => {
          if (names.length === 0) return node.type === 'document';
          return node.type === 'element' && (names[0] === null || names[0] === name);
        })
        .sort((a, b) => b.pattern.priority - a.pattern.priority || b.order - a.order);
      this.rulesByName.set(name, rules);
    }
    for (const { pattern, template } of rules) if (matchesPattern(pattern, node)) return template;
    return null;
  }
}

/** What each instruction can have. Anything else in a stylesheet is refused. */
const ATTRIBUTES: Record<string, readonly string[]> = {
  'apply-templates': ['select'],
  attribute: ['name'],
  // It has no select. MacDive.xslt and uddf.xslt give one, which libxslt ignores too.
  'call-template': ['name', 'select'],
  choose: [],
  'copy-of': ['select'],
  'for-each': ['select'],
  if: ['test'],
  include: ['href'],
  key: ['name', 'match', 'use'],
  otherwise: [],
  output: ['method', 'indent', 'encoding'],
  param: ['name', 'select'],
  sort: ['select', 'data-type', 'order'],
  'strip-space': ['elements'],
  stylesheet: ['version', 'extension-element-prefixes'],
  template: ['match', 'name'],
  text: [],
  'value-of': ['select'],
  variable: ['name', 'select'],
  when: ['test'],
  'with-param': ['name', 'select'],
};

/** The variables that can be seen from an instruction, by the names they have there. */
type Variables = Map<string, number>;

class Compiler {
  readonly sheet = new Stylesheet();
  private readonly globalSlots: Variables = new Map();
  private readonly called: string[] = [];
  /** Slots the template at hand has so far. */
  private slots = 0;

  constructor(private readonly load: (name: string) => string | undefined) {}

  compile(name: string): Stylesheet {
    const elements = this.topLevel(name);
    // A template can use a variable that is declared after it.
    for (const element of elements) {
      if (element.name !== 'variable' && element.name !== 'param') continue;
      const variable = required(element, 'name');
      if (this.globalSlots.has(variable)) refuse(element, `$${variable} is there twice`);
      this.globalSlots.set(variable, this.globalSlots.size);
    }
    for (const element of elements) this.declaration(element);
    for (const template of this.called) {
      if (!this.sheet.named.has(template)) {
        throw new XsltError(`${name}: no template has the name ${template}`);
      }
    }
    return this.sheet;
  }

  /** What is in the stylesheet, with the ones it includes in their place. */
  private topLevel(name: string): XmlElement[] {
    const source = this.load(name);
    if (source === undefined) throw new XsltError(`No stylesheet ${name}`);
    const document = readDocument(source);
    const root = document === null ? null : rootElement(document);
    if (root === null) throw new XsltError(`${name} is not XML`);
    if (root.uri !== XSL_URI || root.name !== 'stylesheet') {
      throw new XsltError(`${name} is not a stylesheet`);
    }
    checkAttributes(root);
    const elements: XmlElement[] = [];
    for (const child of root.children) {
      if (child.type === 'text') {
        if (!isBlank(child.value)) refuse(root, 'a text outside of a template');
      } else if (child.uri !== XSL_URI) {
        refuse(child, 'not within a template');
      } else if (child.name === 'include') {
        elements.push(...this.topLevel(required(child, 'href')));
      } else {
        elements.push(child);
      }
    }
    return elements;
  }

  private declaration(element: XmlElement): void {
    const { sheet } = this;
    checkAttributes(element);
    const scope = this.scope(element, new Map());
    switch (element.name) {
      case 'output': {
        const method = attributeOf(element, 'method');
        if (method !== 'xml' && method !== 'text') refuse(element, `method ${method}`);
        sheet.isText = method === 'text';
        break;
      }
      case 'strip-space':
        if (required(element, 'elements') !== '*') refuse(element, 'not for all elements');
        sheet.stripsSpace = true;
        break;
      case 'key': {
        const name = required(element, 'name');
        if (sheet.keys.has(name)) refuse(element, `the key ${name} is there twice`);
        sheet.keys.set(name, {
          patterns: compilePattern(required(element, 'match'), scope),
          use: compileXPath(required(element, 'use'), scope),
        });
        break;
      }
      case 'param':
      case 'variable':
        this.slots = 0;
        sheet.globals.push({
          name: required(element, 'name'),
          isParameter: element.name === 'param',
          binding: this.binding(element, new Map()),
        });
        // Its body runs with the variables of nobody.
        if (this.slots > 0) refuse(element, 'variables within a global variable');
        break;
      case 'template':
        this.template(element, scope);
        break;
      default:
        refuse(element, 'not supported here');
    }
  }

  private template(element: XmlElement, scope: Scope): void {
    this.slots = 0;
    const body = this.body(element.children, new Map());
    const template: Template = { body, slots: this.slots };
    const match = attributeOf(element, 'match');
    const name = attributeOf(element, 'name');
    if (match === undefined && name === undefined) refuse(element, 'without match and name');
    if (match !== undefined) this.sheet.addRules(compilePattern(match, scope), template);
    if (name !== undefined) {
      if (this.sheet.named.has(name)) refuse(element, `the template ${name} is there twice`);
      this.sheet.named.set(name, template);
    }
  }

  private scope(element: XmlElement, variables: Variables): Scope {
    return {
      namespaceOf: (prefix) => namespaceAt(element, prefix),
      variable: (name) => {
        const local = variables.get(name);
        if (local !== undefined) return (context) => context.locals[local];
        const global = this.globalSlots.get(name);
        return global === undefined ? undefined : (context) => context.run.global(global);
      },
    };
  }

  private expression(element: XmlElement, attribute: string, variables: Variables): Expression {
    return compileXPath(required(element, attribute), this.scope(element, variables));
  }

  /** The value of a variable, a parameter or what is given for one. */
  private binding(element: XmlElement, variables: Variables): Binding {
    const hasSelect = attributeOf(element, 'select') !== undefined;
    const select = hasSelect ? this.expression(element, 'select', variables) : null;
    const body = this.body(element.children, variables);
    if (hasSelect && body.length > 0) refuse(element, 'select and a content');
    return { select, body, isText: hasSelect || areTexts(body) };
  }

  private bind(element: XmlElement, variables: Variables): number {
    const slot = this.slots++;
    variables.set(required(element, 'name'), slot);
    return slot;
  }

  private body(nodes: readonly XmlChild[], outer: Variables): Instruction[] {
    // What is bound here is gone after it.
    const variables: Variables = new Map(outer);
    const body: Instruction[] = [];
    for (const node of nodes) {
      if (node.type === 'text') {
        if (!isBlank(node.value)) body.push(new LiteralText(node.value));
      } else if (node.uri === XSL_URI) {
        const instruction = this.instruction(node, variables);
        if (instruction !== null) body.push(instruction);
      } else {
        body.push(this.element(node, variables));
      }
    }
    return body;
  }

  private instruction(element: XmlElement, variables: Variables): Instruction | null {
    checkAttributes(element);
    const { children } = element;
    switch (element.name) {
      case 'text': {
        const value = textContent(element);
        return value === '' ? null : new LiteralText(value);
      }
      case 'value-of':
        return new ValueOf(this.expression(element, 'select', variables));
      case 'copy-of':
        return new CopyOf(this.expression(element, 'select', variables));
      case 'if': {
        const test = this.expression(element, 'test', variables);
        return new Choose([{ test, body: this.body(children, variables) }]);
      }
      case 'choose':
        return new Choose(
          childrenOf(element, ['when', 'otherwise']).map((branch) => ({
            test: branch.name === 'when' ? this.expression(branch, 'test', variables) : null,
            body: this.body(branch.children, variables),
          })),
        );
      case 'variable': {
        const binding = this.binding(element, variables);
        return new SetVariable(this.bind(element, variables), binding);
      }
      case 'param': {
        const binding = this.binding(element, variables);
        return new TakeParameter(required(element, 'name'), this.bind(element, variables), binding);
      }
      case 'for-each': {
        const select = this.expression(element, 'select', variables);
        const isSort = (node: XmlChild): node is XmlElement =>
          node.type === 'element' && node.uri === XSL_URI && node.name === 'sort';
        const sorts = children.filter(isSort).map((sort) => this.sortKey(sort, variables));
        const rest = children.filter((node) => !isSort(node));
        return new ForEach(this.sheet, select, sorts, this.body(rest, variables));
      }
      case 'call-template': {
        const name = required(element, 'name');
        this.called.push(name);
        return new CallTemplate(this.sheet, name, this.parameters(element, variables));
      }
      case 'apply-templates': {
        const select = compileXPath(
          attributeOf(element, 'select') ?? 'node()',
          this.scope(element, variables),
        );
        return new ApplyTemplates(this.sheet, select, this.parameters(element, variables));
      }
      case 'attribute': {
        const name = this.textTemplate(element, required(element, 'name'), variables);
        return new MakeAttribute(name, this.body(children, variables));
      }
      default:
        return refuse(element, 'not supported');
    }
  }

  private sortKey(element: XmlElement, variables: Variables): SortKey {
    checkAttributes(element);
    return {
      select: this.expression(element, 'select', variables),
      isNumber: oneOf(element, 'data-type', ['text', 'number']) === 'number',
      isDescending: oneOf(element, 'order', ['ascending', 'descending']) === 'descending',
    };
  }

  private parameters(element: XmlElement, variables: Variables): Parameter[] {
    return childrenOf(element, ['with-param']).map((child) => ({
      name: required(child, 'name'),
      binding: this.binding(child, variables),
    }));
  }

  private element(element: XmlElement, variables: Variables): Instruction {
    const attributes = element.attributes.map((attribute) => ({
      name: attribute.name,
      value: this.textTemplate(element, attribute.value, variables),
    }));
    return new MakeElement(element, attributes, this.body(element.children, variables));
  }

  private textTemplate(element: XmlElement, text: string, variables: Variables): TextTemplate {
    if (!/[{}]/.test(text)) return () => text;
    const parts: TextTemplate[] = [];
    const pieces = /\{\{|\}\}|\{((?:[^{}"']|"[^"]*"|'[^']*')+)\}|[^{}]+/y;
    while (pieces.lastIndex < text.length) {
      const match = pieces.exec(text);
      if (match === null) return refuse(element, `cannot read '${text}'`);
      const [piece, source] = match;
      if (source === undefined) {
        const literal = piece === '{{' || piece === '}}' ? piece[0] : piece;
        parts.push(() => literal);
      } else {
        const expression = compileXPath(source, this.scope(element, variables));
        parts.push((context) => toText(expression.evaluate(context)));
      }
    }
    if (parts.length === 1) return parts[0];
    return (context) => parts.map((part) => part(context)).join('');
  }
}

function refuse(element: XmlElement, reason: string): never {
  const { prefix, name } = element;
  throw new XsltError(`<${prefix === '' ? '' : `${prefix}:`}${name}>: ${reason}`);
}

function required(element: XmlElement, name: string): string {
  return attributeOf(element, name) ?? refuse(element, `no ${name}`);
}

/** The value of an attribute, which is the first of `values` if it is not there. */
function oneOf(element: XmlElement, name: string, values: readonly string[]): string {
  const value = attributeOf(element, name) ?? values[0];
  return values.includes(value) ? value : refuse(element, `${name} ${value}`);
}

function checkAttributes(element: XmlElement): void {
  if (!Object.hasOwn(ATTRIBUTES, element.name)) refuse(element, 'not supported');
  for (const { name } of element.attributes) {
    if (!ATTRIBUTES[element.name].includes(name)) refuse(element, `${name} is not supported`);
  }
}

/** The elements in `element`, which can have no others than `names`. */
function childrenOf(element: XmlElement, names: readonly string[]): XmlElement[] {
  const found: XmlElement[] = [];
  for (const child of element.children) {
    if (child.type === 'text' && isBlank(child.value)) continue;
    if (child.type === 'text' || child.uri !== XSL_URI || !names.includes(child.name)) {
      refuse(element, 'a content it cannot have');
    }
    checkAttributes(child);
    found.push(child);
  }
  return found;
}

function namespaceAt(element: XmlElement, prefix: string): string | undefined {
  for (let at: XmlNode | null = element; at?.type === 'element'; at = at.parent) {
    const declared = at.namespaces.find((namespace) => namespace.prefix === prefix);
    if (declared !== undefined) return declared.uri;
  }
  return undefined;
}

/** `load` gives the text of a stylesheet, of this one and of those it includes. */
export function compileStylesheet(
  name: string,
  load: (name: string) => string | undefined,
): Stylesheet {
  return new Compiler(load).compile(name);
}

// Running it.

const SURROGATE = /[\ud800-\udbff]/;

function hasSurrogates(document: XmlDocument): boolean {
  for (let at = document.children[0] ?? null; at !== null; at = nextInTree(at, document)!) {
    if (at.type === 'text') {
      if (SURROGATE.test(at.value)) return true;
    } else if (at.attributes.some(({ value }) => SURROGATE.test(value))) {
      return true;
    }
  }
  return false;
}

function* runTasks(tasks: Task[]): Steps<void> {
  let count = 0;
  while (tasks.length > 0) {
    tasks[tasks.length - 1].step(tasks);
    if (++count % TASKS_PER_STEP === 0) yield;
  }
}

/** Finds the values of global variables when somebody asks for them. */
function globalValues(
  sheet: Stylesheet,
  context: Context,
  parameters: Record<string, string>,
): (slot: number) => Value {
  const values: (Value | undefined)[] = [];
  const open = new Set<number>();
  return (slot) => {
    const known = values[slot];
    if (known !== undefined) return known;
    const { name, isParameter, binding } = sheet.globals[slot];
    if (open.has(slot)) throw new XsltError(`$${name} depends on itself`);
    open.add(slot);
    let value: Value;
    if (isParameter && Object.hasOwn(parameters, name)) {
      const nothing: Scope = { namespaceOf: () => undefined, variable: () => undefined };
      value = compileXPath(parameters[name], nothing).evaluate(context);
    } else if (binding.isText) {
      value = valueNow(binding, context);
    } else {
      const output = new TreeOutput();
      runSteps(runTasks([new Frame(binding.body, context, output, NO_ARGUMENTS, 0)]));
      value = output.value();
    }
    values[slot] = value;
    return value;
  };
}

/** The nodes of `key` in the source by their value. */
function keyIndex({ patterns, use }: Key, context: Context): Map<string, XmlNode[]> {
  const index = new Map<string, XmlNode[]>();
  const { run } = context;
  const inner = new Context(run, context.current, [], context.node, 1, 1);
  for (let at = run.source.children[0] ?? null; at !== null; at = nextInTree(at, run.source)!) {
    const node = at;
    if (!patterns.some((pattern) => matchesPattern(pattern, node))) continue;
    inner.node = node;
    const value = use.evaluate(inner);
    const texts = Array.isArray(value) ? value.map(textContent) : [toText(value)];
    for (const text of texts) {
      const nodes = index.get(text);
      if (nodes === undefined) index.set(text, [node]);
      else if (nodes[nodes.length - 1] !== node) nodes.push(node);
    }
  }
  return index;
}

/**
 * Runs a stylesheet over `document`, which loses the white space the stylesheet strips. The
 * result is a document, or a text for a stylesheet with that output method. A parameter is
 * an XPath expression, as for libxslt: a text brings its quotes.
 */
export function* applyStylesheet(
  sheet: Stylesheet,
  document: XmlDocument,
  parameters: Record<string, string> = {},
): Steps<XmlDocument | string> {
  if (sheet.stripsSpace) stripBlankText(document);
  const isAstral =
    hasSurrogates(document) || Object.values(parameters).some((value) => SURROGATE.test(value));
  const run = new Run(document, isAstral);
  const context = new Context(run, document, [], document, 1, 1);
  run.global = globalValues(sheet, context, parameters);
  const indexes = new Map<string, Map<string, XmlNode[]>>();
  run.key = (name, value) => {
    let index = indexes.get(name);
    if (index === undefined) {
      const key = sheet.keys.get(name);
      if (key === undefined) throw new XsltError(`No key ${name}`);
      index = keyIndex(key, context);
      indexes.set(name, index);
    }
    return index.get(value) ?? [];
  };

  const output = sheet.isText ? new TextOutput() : new TreeOutput();
  yield* runTasks([new Iteration([document], null, sheet, context, output, NO_ARGUMENTS, 0)]);
  return output.finish();
}

const compiled = new Map<string, Stylesheet>();

/** One of the app's stylesheets, compiled at its first use. */
function stylesheet(name: string): Stylesheet {
  let sheet = compiled.get(name);
  if (sheet === undefined) {
    sheet = compileStylesheet(name, (file) =>
      Object.hasOwn(STYLESHEETS, file) ? STYLESHEETS[file] : undefined,
    );
    compiled.set(name, sheet);
  }
  return sheet;
}

/** applyStylesheet() with a stylesheet of the app, by its file name, in pieces. */
export function transformSteps(
  stylesheetName: string,
  document: XmlDocument,
  params: Record<string, string> = {},
): Steps<XmlDocument | string> {
  return applyStylesheet(stylesheet(stylesheetName), document, params);
}

/** The same at once. */
export function transform(
  stylesheetName: string,
  document: XmlDocument,
  params: Record<string, string> = {},
): XmlDocument | string {
  return runSteps(transformSteps(stylesheetName, document, params));
}

/** The same with a stylesheet whose result is a text. */
export function transformToText(
  stylesheetName: string,
  document: XmlDocument,
  params: Record<string, string> = {},
): string {
  const result = transform(stylesheetName, document, params);
  if (typeof result !== 'string') throw new XsltError(`${stylesheetName} does not make a text`);
  return result;
}
