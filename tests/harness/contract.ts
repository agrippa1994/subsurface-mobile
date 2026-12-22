// AI-generated (Claude)
// Reads what modules/ssrf-core/src/methods.ts promises, and holds a reply against it.
//
// The types are gone at run time, so this asks the TypeScript compiler for them. That
// keeps them the only description of a reply: there is no schema beside them to forget.

import { join } from 'node:path';
import ts from 'typescript';

import { MODULE_ROOT } from './fixtures';

const SOURCE = join(MODULE_ROOT, 'src/methods.ts');

export type Contract = {
  /** The methods `CoreReplies` names. */
  methods: string[];
  /** What is wrong with a reply, by path: missing fields, unknown ones, other types. */
  check(method: string, reply: unknown): string[];
};

export function readContract(): Contract {
  const program = ts.createProgram([SOURCE], {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const checker = program.getTypeChecker();
  const file = program.getSourceFile(SOURCE)!;
  const declaration = file.statements.find(
    (node): node is ts.TypeAliasDeclaration =>
      ts.isTypeAliasDeclaration(node) && node.name.text === 'CoreReplies',
  )!;
  const replies = new Map(
    checker
      .getTypeAtLocation(declaration.name)
      .getProperties()
      .map((property) => [property.name, checker.getTypeOfSymbol(property)]),
  );

  function mismatch(type: ts.Type, value: unknown, path: string): string[] {
    if (type.isUnion()) {
      // The member that fits, or what is wrong with the one that comes closest.
      let closest: string[] | undefined;
      for (const member of type.types) {
        const problems = mismatch(member, value, path);
        if (problems.length === 0) {
          return [];
        }
        // "is not a ..." says it is another member altogether.
        const sameShape = !problems.some((problem) => problem.startsWith(`${path}: `));
        if (sameShape && (!closest || problems.length < closest.length)) {
          closest = problems;
        }
      }
      return closest ?? [wrong(type, value, path)];
    }
    if (type.isStringLiteral() || type.isNumberLiteral()) {
      return value === type.value ? [] : [wrong(type, value, path)];
    }
    if (type.flags & ts.TypeFlags.BooleanLiteral) {
      return String(value) === checker.typeToString(type) ? [] : [wrong(type, value, path)];
    }
    for (const [flag, name] of [
      [ts.TypeFlags.String, 'string'],
      [ts.TypeFlags.Number, 'number'],
      [ts.TypeFlags.Undefined, 'undefined'],
    ] as const) {
      if (type.flags & flag) {
        return typeof value === name ? [] : [wrong(type, value, path)];
      }
    }
    if (type.flags & ts.TypeFlags.Null) {
      return value === null ? [] : [wrong(type, value, path)];
    }
    if (type.flags & ts.TypeFlags.Never) {
      return [wrong(type, value, path)];
    }
    if (checker.isArrayType(type)) {
      if (!Array.isArray(value)) {
        return [wrong(type, value, path)];
      }
      const [element] = checker.getTypeArguments(type as ts.TypeReference);
      return value.flatMap((item) => mismatch(element, item, `${path}[]`));
    }
    if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) {
      // Anything else (any, unknown, a type parameter) would check nothing.
      throw new Error(`${path}: the contract cannot check ${checker.typeToString(type)}`);
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return [wrong(type, value, path)];
    }
    const fields = value as Record<string, unknown>;
    const problems: string[] = [];
    const known = new Set<string>();
    for (const property of type.getProperties()) {
      known.add(property.name);
      const at = `${path}.${property.name}`;
      if (property.name in fields) {
        problems.push(...mismatch(checker.getTypeOfSymbol(property), fields[property.name], at));
      } else if (!(property.flags & ts.SymbolFlags.Optional)) {
        problems.push(`${at} is missing`);
      }
    }
    const rest = type.getStringIndexType();
    for (const [name, field] of Object.entries(fields)) {
      if (known.has(name)) {
        continue;
      }
      const other = rest && !(rest.flags & ts.TypeFlags.Never) ? rest : undefined;
      problems.push(
        ...(other ? mismatch(other, field, `${path}.*`) : [`${path}.${name} is in no type`]),
      );
    }
    return problems;
  }

  function wrong(type: ts.Type, value: unknown, path: string): string {
    const shown = JSON.stringify(value) ?? 'undefined';
    return `${path}: ${shown.slice(0, 60)} is not ${checker.typeToString(type)}`;
  }

  return {
    methods: [...replies.keys()].sort(),
    check(method, reply) {
      const type = replies.get(method);
      return type ? [...new Set(mismatch(type, reply, method))] : [`${method} is in no type`];
    },
  };
}
