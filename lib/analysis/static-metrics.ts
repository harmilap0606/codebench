import { parser as javascriptParser } from "@lezer/javascript";
import { parser as pythonParser } from "@lezer/python";

export const STATIC_ANALYZER_VERSION = "static-syntax-v1";
export const MAX_STATIC_SOURCE_BYTES = 48 * 1024;

export type StaticMetricsLanguage = "python" | "javascript";

export type StaticCodeMetrics = {
  sourceLineCount: number;
  codeLineCount: number;
  functionCount: number;
  maximumFunctionLines: number;
  maximumControlNesting: number;
  repeatedStatementCount: number;
  singleCharacterIdentifierCount: number;
  parseErrorCount: number;
};

const commentNodes = new Set(["Comment", "LineComment", "BlockComment"]);
const functionNodes = new Set([
  "FunctionDefinition",
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunction",
]);
const controlNodes = new Set([
  "IfStatement",
  "ForStatement",
  "ForInStatement",
  "WhileStatement",
  "DoStatement",
  "TryStatement",
  "CatchClause",
  "SwitchStatement",
  "ConditionalExpression",
  "ComprehensionFor",
  "ComprehensionIf",
]);
const statementNodes = new Set([
  "AssignStatement",
  "ExpressionStatement",
  "ReturnStatement",
  "RaiseStatement",
  "ThrowStatement",
  "VariableDeclaration",
  "BreakStatement",
  "ContinueStatement",
  "PassStatement",
]);
const identifierNodes = new Set(["VariableName", "VariableDefinition"]);

function lineAt(offset: number, starts: number[]) {
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (starts[middle] <= offset) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

function statementFingerprint(
  root: ReturnType<typeof pythonParser.parse>["topNode"],
  source: string,
) {
  const pending = [root];
  const tokens: string[] = [];
  let length = 0;
  while (pending.length) {
    const node = pending.pop()!;
    if (commentNodes.has(node.name)) continue;
    if (node.firstChild) {
      const children: typeof node[] = [];
      let child: typeof node | null = node.firstChild;
      while (child !== null) {
        children.push(child);
        child = child.nextSibling;
      }
      for (let index = children.length - 1; index >= 0; index--)
        pending.push(children[index]);
      continue;
    }

    const value = identifierNodes.has(node.name)
      ? "$identifier"
      : source.slice(node.from, node.to);
    length += node.name.length + value.length;
    if (length > 2048) return null;
    tokens.push(`${node.name}:${value}`);
  }
  return tokens.join("|");
}

export function analyzeStaticCode(
  language: StaticMetricsLanguage,
  source: string,
): StaticCodeMetrics {
  if (new TextEncoder().encode(source).byteLength > MAX_STATIC_SOURCE_BYTES)
    throw new Error("Source exceeds the static analysis limit.");

  const parser = language === "python" ? pythonParser : javascriptParser;
  const tree = parser.parse(source);
  const lineStarts = [0];
  for (let index = 0; index < source.length; index++) {
    if (source[index] === "\n") lineStarts.push(index + 1);
  }

  const codeLines = new Set<number>();
  const functionRanges: { from: number; to: number }[] = [];
  const statementCounts = new Map<string, number>();
  let maximumControlNesting = 0;
  let controlNesting = 0;
  let functionCount = 0;
  let singleCharacterIdentifierCount = 0;
  let parseErrorCount = 0;

  tree.iterate({
    enter(ref) {
      const node = ref.node;
      if (node.type.isError) parseErrorCount++;

      if (controlNodes.has(node.name)) {
        controlNesting++;
        maximumControlNesting = Math.max(
          maximumControlNesting,
          controlNesting,
        );
      }

      if (functionNodes.has(node.name)) {
        functionCount++;
        functionRanges.push({ from: node.from, to: node.to });
      }

      if (
        !node.firstChild &&
        !node.type.isError &&
        !commentNodes.has(node.name) &&
        node.to > node.from
      ) {
        const first = lineAt(node.from, lineStarts);
        const last = lineAt(node.to - 1, lineStarts);
        for (let line = first; line <= last; line++) codeLines.add(line);
        if (
          identifierNodes.has(node.name) &&
          source.slice(node.from, node.to).length === 1
        )
          singleCharacterIdentifierCount++;
      }

      if (statementNodes.has(node.name)) {
        const fingerprint = statementFingerprint(node, source);
        if (fingerprint)
          statementCounts.set(
            fingerprint,
            (statementCounts.get(fingerprint) ?? 0) + 1,
          );
      }
    },
    leave(ref) {
      if (controlNodes.has(ref.node.name)) controlNesting--;
    },
  });

  const codeLineList = [...codeLines].sort((a, b) => a - b);
  const functionLineCounts = functionRanges.map(({ from, to }) => {
    const first = lineAt(from, lineStarts);
    const last = lineAt(Math.max(from, to - 1), lineStarts);
    let low = 0;
    let high = codeLineList.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (codeLineList[middle] < first) low = middle + 1;
      else high = middle;
    }
    const start = low;
    while (low < codeLineList.length && codeLineList[low] <= last) low++;
    return low - start;
  });
  const repeatedStatementCount = [...statementCounts.values()].reduce(
    (total, count) => total + Math.max(0, count - 1),
    0,
  );

  return {
    sourceLineCount: source.length
      ? source.split(/\r\n|\r|\n/).length -
        (/\r\n$|\r$|\n$/.test(source) ? 1 : 0)
      : 0,
    codeLineCount: codeLines.size,
    functionCount,
    maximumFunctionLines: Math.max(0, ...functionLineCounts),
    maximumControlNesting,
    repeatedStatementCount,
    singleCharacterIdentifierCount,
    parseErrorCount,
  };
}
