// AI-generated (Claude)
// A document as a tree, for what goes through a stylesheet: libxml2's tree with what of it
// the stylesheets and core/parse-xml.cpp use. A logbook of our own is read with the events
// of reader.ts instead, which make no tree.

import { runSteps, type Steps } from '../steps';
import { isBlank, parseXml, type XmlHandler } from './reader';

/**
 * Says where a node is among all nodes ever made, of any document. Nodes are made in the
 * order of their document, so this is document order.
 */
let lastOrder = 0;

export class XmlAttribute {
  readonly type = 'attribute';
  readonly order: number;

  constructor(
    readonly parent: XmlElement,
    /** Without the prefix. */
    readonly name: string,
    readonly prefix: string,
    public uri: string,
    public value: string,
  ) {
    this.order = ++lastOrder;
  }
}

export class XmlText {
  readonly type = 'text';
  readonly order: number = ++lastOrder;
  parent: XmlParent | null = null;
  /** Its place among the children of `parent`. */
  index = 0;

  constructor(
    public value: string,
    /** Text beside a CDATA section stays apart from it, as in libxml2. */
    readonly isCdata = false,
  ) {}
}

/** An `xmlns` or `xmlns:prefix` of an element. */
export type XmlNamespace = { prefix: string; uri: string };

export class XmlElement {
  readonly type = 'element';
  readonly order: number = ++lastOrder;
  parent: XmlParent | null = null;
  index = 0;
  readonly attributes: XmlAttribute[] = [];
  readonly children: XmlChild[] = [];
  /** What the element declares itself. They are not among the attributes. */
  namespaces: XmlNamespace[] = [];

  constructor(
    /** Without the prefix, unless nothing declares that prefix. */
    readonly name: string,
    readonly prefix = '',
    public uri = '',
  ) {}
}

export class XmlDocument {
  readonly type = 'document';
  readonly order: number = ++lastOrder;
  readonly parent = null;
  readonly children: XmlChild[] = [];
}

export type XmlChild = XmlElement | XmlText;
export type XmlParent = XmlElement | XmlDocument;
export type XmlNode = XmlDocument | XmlChild | XmlAttribute;

export function rootElement(document: XmlDocument): XmlElement | null {
  for (const child of document.children) if (child.type === 'element') return child;
  return null;
}

/** An attribute without a namespace, or undefined. */
export function attributeOf(element: XmlElement, name: string): string | undefined {
  for (const attribute of element.attributes) {
    if (attribute.name === name && attribute.uri === '') return attribute.value;
  }
  return undefined;
}

export function appendChild(parent: XmlParent, child: XmlChild): void {
  child.parent = parent;
  child.index = parent.children.length;
  parent.children.push(child);
}

/** All text in a node, in the order of the document. XPath calls it the string value. */
export function textContent(node: XmlNode): string {
  if (node.type === 'text' || node.type === 'attribute') return node.value;
  const { children } = node;
  if (children.length === 0) return '';
  if (children.length === 1 && children[0].type === 'text') return children[0].value;
  const parts: string[] = [];
  let at: XmlChild | null = children[0];
  while (at !== null) {
    if (at.type === 'text') parts.push(at.value);
    at = nextInTree(at, node);
  }
  return parts.join('');
}

/** The node after this one in document order, attributes left out, within `top`. */
export function nextInTree(node: XmlChild, top: XmlParent): XmlChild | null {
  if (node.type === 'element' && node.children.length > 0) return node.children[0];
  let at = node;
  for (;;) {
    const parent: XmlParent | null = at.parent;
    if (parent === null) return null;
    if (at.index + 1 < parent.children.length) return parent.children[at.index + 1];
    if (parent === top || parent.type === 'document') return null;
    at = parent;
  }
}

const XML_URI = 'http://www.w3.org/XML/1998/namespace';

/** The document of `text`. Null, and why, if it is not well formed. */
export function* parseDocument(
  text: string,
): Steps<{ document: XmlDocument | null; errors: string[] }> {
  const builder = new DocumentBuilder();
  const { errors } = yield* parseXml(text, builder);
  return { document: errors.length > 0 ? null : builder.document, errors };
}

/** Like parseDocument(), at once and without the reasons. */
export function readDocument(text: string): XmlDocument | null {
  return runSteps(parseDocument(text)).document;
}

class DocumentBuilder implements XmlHandler {
  readonly document = new XmlDocument();
  private current: XmlParent = this.document;
  /** What each prefix stands for now, '' for names without one. */
  private scope: Map<string, string> = new Map([['xml', XML_URI]]);
  /** The scopes to go back to, by the element that replaced them. */
  private readonly outer: { element: XmlElement; scope: Map<string, string> }[] = [];

  open(name: string, attributes: string[]): void {
    let namespaces: XmlNamespace[] | null = null;
    for (let i = 0; i < attributes.length; i += 2) {
      const attribute = attributes[i];
      if (!attribute.startsWith('xmlns')) continue;
      const prefix = attribute === 'xmlns' ? '' : attribute.slice(6);
      if (attribute.length > 5 && attribute[5] !== ':') continue;
      namespaces ??= [];
      namespaces.push({ prefix, uri: attributes[i + 1] });
    }
    const outerScope = this.scope;
    if (namespaces !== null) {
      this.scope = new Map(outerScope);
      for (const { prefix, uri } of namespaces) this.scope.set(prefix, uri);
    }

    const qualified = this.resolve(name);
    const element = new XmlElement(
      qualified.name,
      qualified.prefix,
      qualified.prefix === '' ? (this.scope.get('') ?? '') : qualified.uri,
    );
    if (namespaces !== null) {
      element.namespaces = namespaces;
      this.outer.push({ element, scope: outerScope });
    }
    for (let i = 0; i < attributes.length; i += 2) {
      const attribute = attributes[i];
      if (namespaces !== null && (attribute === 'xmlns' || attribute.startsWith('xmlns:'))) {
        continue;
      }
      const { name: local, prefix, uri } = this.resolve(attribute);
      element.attributes.push(new XmlAttribute(element, local, prefix, uri, attributes[i + 1]));
    }
    appendChild(this.current, element);
    this.current = element;
  }

  text(value: string, isCdata: boolean): void {
    appendChild(this.current, new XmlText(value, isCdata));
  }

  close(): void {
    const element = this.current as XmlElement;
    const outer = this.outer[this.outer.length - 1];
    if (outer !== undefined && outer.element === element) {
      this.scope = outer.scope;
      this.outer.pop();
    }
    this.current = element.parent!;
  }

  private resolve(qualified: string): { name: string; prefix: string; uri: string } {
    const colon = qualified.indexOf(':');
    const prefix = colon < 0 ? '' : qualified.slice(0, colon);
    const uri = prefix === '' ? undefined : this.scope.get(prefix);
    return uri === undefined
      ? { name: qualified, prefix: '', uri: '' }
      : { name: qualified.slice(colon + 1), prefix, uri };
  }
}

/**
 * Takes the namespaces `matches` says yes to out of the document, so that names without a
 * prefix in a stylesheet find what was in them (strip_xml_namespace() in parse-xml.cpp).
 */
export function stripNamespaces(document: XmlDocument, matches: (uri: string) => boolean): void {
  let at: XmlChild | null = document.children[0] ?? null;
  while (at !== null) {
    if (at.type === 'element') {
      if (at.uri !== '' && matches(at.uri)) at.uri = '';
      for (const attribute of at.attributes) {
        if (attribute.uri !== '' && matches(attribute.uri)) attribute.uri = '';
      }
      if (at.namespaces.length > 0) at.namespaces = at.namespaces.filter((n) => !matches(n.uri));
    }
    at = nextInTree(at, document);
  }
}

/** Takes out the text that is white space alone, as `xsl:strip-space` asks for. */
export function stripBlankText(document: XmlDocument): void {
  let at: XmlChild | XmlDocument | null = document;
  while (at !== null) {
    if (at.type !== 'text') {
      const { children }: { children: XmlChild[] } = at;
      let kept = 0;
      for (const child of children) {
        if (child.type === 'text' && !child.isCdata && isBlank(child.value)) continue;
        child.index = kept;
        children[kept++] = child;
      }
      children.length = kept;
    }
    at = at.type === 'document' ? (at.children[0] ?? null) : nextInTree(at, document);
  }
}

/**
 * Tells `handler` what the tree has, as parseXml() does for a text. So whoever reads a
 * logbook needs one reader for both.
 */
export function walkDocument(document: XmlDocument, handler: XmlHandler): void {
  let at: XmlChild | null = document.children[0] ?? null;
  while (at !== null) {
    if (at.type === 'text') {
      handler.text(at.value, at.isCdata);
    } else {
      const attributes: string[] = [];
      for (const { prefix, uri } of at.namespaces) {
        attributes.push(prefix === '' ? 'xmlns' : `xmlns:${prefix}`, uri);
      }
      for (const attribute of at.attributes) attributes.push(nameOf(attribute), attribute.value);
      handler.open(nameOf(at), attributes);
      if (at.children.length > 0) {
        at = at.children[0];
        continue;
      }
      handler.close(nameOf(at));
    }
    // On to the next sibling, ending every element that is done on the way.
    let node: XmlChild = at;
    at = null;
    while (at === null) {
      const parent: XmlParent = node.parent!;
      if (node.index + 1 < parent.children.length) {
        at = parent.children[node.index + 1];
      } else if (parent.type === 'document') {
        return;
      } else {
        handler.close(nameOf(parent));
        node = parent;
      }
    }
  }
}

/** The name as written, with its prefix. */
function nameOf(node: XmlElement | XmlAttribute): string {
  return node.prefix === '' ? node.name : `${node.prefix}:${node.name}`;
}

/** The document as XML, without a declaration and without white space of its own. */
export function serializeXml(document: XmlDocument): string {
  const out: string[] = [];
  let isOpen = false;
  const endTag = () => {
    if (isOpen) out.push('>');
    isOpen = false;
  };
  walkDocument(document, {
    open(name, attributes) {
      endTag();
      out.push('<', name);
      for (let i = 0; i < attributes.length; i += 2) {
        out.push(' ', attributes[i], '="', escape(attributes[i + 1], true), '"');
      }
      isOpen = true;
    },
    text(value) {
      endTag();
      out.push(escape(value, false));
    },
    close(name) {
      if (isOpen) out.push('/>');
      else out.push('</', name, '>');
      isOpen = false;
    },
  });
  return out.join('');
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  '\n': '&#10;',
  '\t': '&#9;',
  '\r': '&#13;',
};

function escape(text: string, isAttribute: boolean): string {
  return text.replace(isAttribute ? /[&<>"\n\t\r]/g : /[&<>\r]/g, (char) => ESCAPES[char]);
}
