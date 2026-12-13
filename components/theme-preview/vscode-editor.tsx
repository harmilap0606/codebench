"use client";

import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import styles from "./vscode-editor.module.css";

export type VsCodeLanguage = "python" | "javascript" | "typescript" | "java" | "cpp";

interface VsCodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: VsCodeLanguage;
  filename?: string;
  ariaLabel?: string;
  minHeight?: number;
  showStatusBar?: boolean;
  onRunShortcut?: () => void;
}

type TokenKind =
  | "plain"
  | "comment"
  | "string"
  | "ctrl"
  | "kw"
  | "fn"
  | "type"
  | "num"
  | "var"
  | "op"
  | "b0"
  | "b1"
  | "b2";

interface Token {
  kind: TokenKind;
  text: string;
}

const CONTROL_KEYWORDS = new Set([
  "if",
  "elif",
  "else",
  "for",
  "while",
  "do",
  "return",
  "import",
  "from",
  "export",
  "try",
  "catch",
  "except",
  "finally",
  "in",
  "not",
  "and",
  "or",
  "is",
  "break",
  "continue",
  "yield",
  "await",
  "async",
  "switch",
  "case",
  "default",
  "throw",
  "raise",
  "with",
  "as",
  "pass",
  "of",
]);

const DECL_KEYWORDS = new Set([
  "def",
  "class",
  "function",
  "const",
  "let",
  "var",
  "type",
  "interface",
  "private",
  "public",
  "protected",
  "readonly",
  "static",
  "final",
  "new",
  "this",
  "self",
  "super",
  "None",
  "True",
  "False",
  "true",
  "false",
  "null",
  "undefined",
  "void",
  "auto",
  "using",
  "namespace",
  "struct",
  "enum",
  "extends",
  "implements",
  "constructor",
  "lambda",
  "global",
  "nonlocal",
  "sizeof",
  "nullptr",
  "template",
  "typename",
]);

const BUILTIN_TYPES = new Set([
  "list",
  "dict",
  "set",
  "tuple",
  "int",
  "float",
  "str",
  "bool",
  "bytes",
  "object",
  "string",
  "number",
  "boolean",
  "any",
  "unknown",
  "never",
  "long",
  "double",
  "char",
  "short",
  "unsigned",
  "size_t",
  "int64_t",
  "uint64_t",
  "Map",
  "Set",
  "Array",
  "Promise",
  "Record",
  "Partial",
  "Deque",
  "ArrayDeque",
  "HashMap",
  "List",
  "String",
  "Long",
  "Integer",
  "Boolean",
  "Math",
  "JSON",
  "std",
  "deque",
  "unordered_map",
  "vector",
  "pair",
  "console",
]);

const BUILTIN_FUNCTIONS = new Set([
  "print",
  "len",
  "range",
  "enumerate",
  "zip",
  "sorted",
  "min",
  "max",
  "sum",
  "abs",
  "isinstance",
  "input",
  "map",
  "filter",
]);

const LANG_META: Record<VsCodeLanguage, { label: string; indent: number; defaultFile: string }> = {
  python: { label: "Python", indent: 4, defaultFile: "solution.py" },
  javascript: { label: "JavaScript", indent: 2, defaultFile: "solution.js" },
  typescript: { label: "TypeScript", indent: 2, defaultFile: "solution.ts" },
  java: { label: "Java", indent: 4, defaultFile: "Solution.java" },
  cpp: { label: "C++20", indent: 2, defaultFile: "solution.cpp" },
};

const OPEN_BRACKETS = new Set(["(", "[", "{"]);
const CLOSE_BRACKETS = new Set([")", "]", "}"]);

function bracketKind(depth: number): TokenKind {
  const mod = ((depth % 3) + 3) % 3;
  if (mod === 0) return "b0";
  if (mod === 1) return "b1";
  return "b2";
}

function tokenizeCode(source: string, language: VsCodeLanguage): Token[] {
  const tokens: Token[] = [];
  const len = source.length;
  let i = 0;
  let bracketDepth = 0;
  let expectDeclName: "fn" | "type" | null = null;

  const isPython = language === "python";
  const isCpp = language === "cpp";

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : "";

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      let start = i;
      while (i < len && (source[i] === " " || source[i] === "\t" || source[i] === "\r" || source[i] === "\n")) {
        i += 1;
      }
      tokens.push({ kind: "plain", text: source.slice(start, i) });
      continue;
    }

    // Comments
    if (isPython && ch === "#") {
      const start = i;
      while (i < len && source[i] !== "\n") i += 1;
      tokens.push({ kind: "comment", text: source.slice(start, i) });
      continue;
    }

    if (!isPython && ch === "/" && next === "/") {
      const start = i;
      while (i < len && source[i] !== "\n") i += 1;
      tokens.push({ kind: "comment", text: source.slice(start, i) });
      continue;
    }

    if (!isPython && ch === "/" && next === "*") {
      const start = i;
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      if (i < len) i += 2;
      tokens.push({ kind: "comment", text: source.slice(start, i) });
      continue;
    }

    // C++ preprocessor directives (#include, #define, etc.)
    if (isCpp && ch === "#") {
      const start = i;
      i += 1;
      while (i < len && /[A-Za-z0-9_]/.test(source[i])) i += 1;
      tokens.push({ kind: "ctrl", text: source.slice(start, i) });
      // Also capture <header> immediately after #include
      if (source.slice(start, i) === "#include") {
        let wsStart = i;
        while (i < len && (source[i] === " " || source[i] === "\t")) i += 1;
        if (i > wsStart) tokens.push({ kind: "plain", text: source.slice(wsStart, i) });
        if (i < len && source[i] === "<") {
          const hStart = i;
          while (i < len && source[i] !== ">" && source[i] !== "\n") i += 1;
          if (i < len && source[i] === ">") i += 1;
          tokens.push({ kind: "string", text: source.slice(hStart, i) });
        }
      }
      continue;
    }

    // Strings (single, double, template, Python triple quotes)
    if (ch === '"' || ch === "'" || (!isPython && ch === "`")) {
      const start = i;
      const quote = ch;
      if (isPython && source.slice(i, i + 3) === quote.repeat(3)) {
        i += 3;
        while (i < len && source.slice(i, i + 3) !== quote.repeat(3)) i += 1;
        if (i < len) i += 3;
        tokens.push({ kind: "comment", text: source.slice(start, i) });
        continue;
      }
      i += 1;
      while (i < len && source[i] !== quote && (quote === "`" || source[i] !== "\n")) {
        if (source[i] === "\\" && i + 1 < len) {
          i += 2;
        } else {
          i += 1;
        }
      }
      if (i < len && source[i] === quote) i += 1;
      tokens.push({ kind: "string", text: source.slice(start, i) });
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      const start = i;
      while (i < len && /[0-9a-fA-FxXoObB._LlUu]/.test(source[i])) i += 1;
      tokens.push({ kind: "num", text: source.slice(start, i) });
      continue;
    }

    // Identifiers & keywords
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      while (i < len && /[A-Za-z0-9_$]/.test(source[i])) i += 1;
      const word = source.slice(start, i);

      // Peek next non-space char to detect function call/definition
      let look = i;
      while (look < len && (source[look] === " " || source[look] === "\t")) look += 1;
      const isFollowedByParen = source[look] === "(";

      let kind: TokenKind = "var";
      if (expectDeclName) {
        kind = expectDeclName;
        expectDeclName = null;
      } else if (CONTROL_KEYWORDS.has(word)) {
        kind = "ctrl";
      } else if (DECL_KEYWORDS.has(word)) {
        kind = "kw";
        if (word === "def" || word === "function") expectDeclName = "fn";
        else if (word === "class" || word === "interface" || word === "type" || word === "struct") {
          expectDeclName = "type";
        }
      } else if (BUILTIN_TYPES.has(word)) {
        kind = "type";
      } else if (BUILTIN_FUNCTIONS.has(word) || isFollowedByParen) {
        kind = "fn";
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && /[a-z]/.test(word)) {
        kind = "type";
      } else {
        kind = "var";
      }

      tokens.push({ kind, text: word });
      continue;
    }

    // Brackets with VS Code rainbow depth colors
    if (OPEN_BRACKETS.has(ch)) {
      tokens.push({ kind: bracketKind(bracketDepth), text: ch });
      bracketDepth += 1;
      i += 1;
      continue;
    }

    if (CLOSE_BRACKETS.has(ch)) {
      bracketDepth = Math.max(0, bracketDepth - 1);
      tokens.push({ kind: bracketKind(bracketDepth), text: ch });
      i += 1;
      continue;
    }

    // Operators & punctuation
    tokens.push({ kind: "op", text: ch });
    i += 1;
  }

  return tokens;
}

const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: styles.tokPlain,
  comment: styles.tokComment,
  string: styles.tokString,
  ctrl: styles.tokCtrl,
  kw: styles.tokKw,
  fn: styles.tokFn,
  type: styles.tokType,
  num: styles.tokNum,
  var: styles.tokVar,
  op: styles.tokOp,
  b0: styles.tokB0,
  b1: styles.tokB1,
  b2: styles.tokB2,
};

function getCursorPosition(text: string, offset: number): { line: number; col: number } {
  const before = text.slice(0, offset);
  const lines = before.split("\n");
  return {
    line: lines.length,
    col: (lines[lines.length - 1]?.length ?? 0) + 1,
  };
}

export default function VsCodeEditor({
  value,
  onChange,
  language,
  filename,
  ariaLabel = "Code editor",
  minHeight = 420,
  showStatusBar = true,
  onRunShortcut,
}: VsCodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });

  const meta = LANG_META[language];
  const lineCount = useMemo(() => Math.max(1, value.split("\n").length), [value]);

  const highlighted = useMemo<ReactNode[]>(() => {
    const tokens = tokenizeCode(value, language);
    return tokens.map((tok, idx) =>
      tok.kind === "plain" ? (
        tok.text
      ) : (
        <span key={idx} className={TOKEN_CLASS[tok.kind]}>
          {tok.text}
        </span>
      ),
    );
  }, [value, language]);

  function syncCursorFromElement(el: HTMLTextAreaElement) {
    setCursor(getCursorPosition(el.value, el.selectionStart ?? 0));
  }

  function handleScroll() {
    const el = textareaRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    setScrollLeft(el.scrollLeft);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (onRunShortcut && (event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      onRunShortcut();
      return;
    }
    if (event.key !== "Tab") return;
    event.preventDefault();
    const el = event.currentTarget;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const indentStr = " ".repeat(meta.indent);
    const nextValue = value.slice(0, start) + indentStr + value.slice(end);
    onChange(nextValue);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      const nextPos = start + indentStr.length;
      textareaRef.current.selectionStart = nextPos;
      textareaRef.current.selectionEnd = nextPos;
      setCursor(getCursorPosition(nextValue, nextPos));
    });
  }

  const activeLineTop = 14 + (cursor.line - 1) * 22 - scrollTop;

  return (
    <div className={styles.shell}>
      <div className={styles.viewport} style={{ minHeight }}>
        <div className={styles.gutter} aria-hidden="true">
          <div
            className={styles.gutterInner}
            style={{ transform: `translateY(${-scrollTop}px)` }}
          >
            {Array.from({ length: lineCount }, (_, idx) => {
              const lineNum = idx + 1;
              return (
                <span
                  key={lineNum}
                  className={`${styles.lineNum} ${
                    cursor.line === lineNum ? styles.lineNumActive : ""
                  }`}
                >
                  {lineNum}
                </span>
              );
            })}
          </div>
        </div>

        <div className={styles.codeStage}>
          <div
            className={styles.activeLineBar}
            aria-hidden="true"
            style={{ top: activeLineTop }}
          />
          <pre className={styles.highlightLayer} aria-hidden="true">
            <code
              className={styles.highlightInner}
              style={{
                display: "block",
                transform: `translate(${-scrollLeft}px, ${-scrollTop}px)`,
              }}
            >
              {highlighted}
              {value.endsWith("\n") ? " " : ""}
            </code>
          </pre>

          <textarea
            ref={textareaRef}
            className={styles.textarea}
            style={{ minHeight, tabSize: meta.indent }}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              syncCursorFromElement(event.target);
            }}
            onClick={(event) => syncCursorFromElement(event.currentTarget)}
            onKeyUp={(event) => syncCursorFromElement(event.currentTarget)}
            onSelect={(event) => syncCursorFromElement(event.currentTarget)}
            onKeyDown={handleKeyDown}
            onScroll={handleScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label={ariaLabel}
          />
        </div>
      </div>

      {showStatusBar && (
        <div className={styles.statusBar}>
          <div className={styles.statusLeft}>
            <span className={styles.statusFile}>{filename ?? meta.defaultFile}</span>
            <span>UTF-8</span>
          </div>
          <div className={styles.statusRight}>
            <span>
              Ln {cursor.line}, Col {cursor.col}
            </span>
            <span>Spaces: {meta.indent}</span>
            <span>{meta.label}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function highlightTerminalLine(line: string, lineIdx: number): ReactNode {
  if (/^[-─=]+$/.test(line.trim())) {
    return (
      <span key={lineIdx} className={styles.tokTermSep}>
        {line}
      </span>
    );
  }

  const colonIdx = line.indexOf("::");
  if (colonIdx !== -1) {
    const left = line.slice(0, colonIdx);
    const right = line.slice(colonIdx + 2);
    const isStrongVerdict = /STRONG HIRE|OFFER ACCEPTED|PASSED/.test(right);
    return (
      <span key={lineIdx}>
        <span className={styles.tokTermKey}>{left}</span>
        <span className={styles.tokTermSep}>::</span>
        <span className={isStrongVerdict ? styles.tokTermPass : styles.tokString}>
          {right}
        </span>
      </span>
    );
  }

  const parts = line.split(/(\[█+\]|\bPASS\b|\bRANK #\d+\b|\b\d+\s*\/\s*\d+\b)/g);
  return (
    <span key={lineIdx}>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith("[█")) {
          return (
            <span key={idx} className={styles.tokTermBar}>
              {part}
            </span>
          );
        }
        if (part === "PASS") {
          return (
            <span key={idx} className={styles.tokTermPass}>
              {part}
            </span>
          );
        }
        if (part.startsWith("RANK #")) {
          return (
            <span key={idx} className={styles.tokFn}>
              {part}
            </span>
          );
        }
        if (/^\d+\s*\/\s*\d+$/.test(part)) {
          return (
            <span key={idx} className={styles.tokNum}>
              {part}
            </span>
          );
        }
        if (idx === 0 && /^[A-Z\s]+$/.test(part.trim())) {
          return (
            <span key={idx} className={styles.tokTermKey}>
              {part}
            </span>
          );
        }
        return (
          <span key={idx} className={styles.tokPlain}>
            {part}
          </span>
        );
      })}
    </span>
  );
}

export function VsCodeCodeBlock({
  code,
  language,
  showLineNumbers = true,
}: {
  code: string;
  language: VsCodeLanguage | "terminal";
  showLineNumbers?: boolean;
}) {
  const lines = useMemo(() => code.split("\n"), [code]);

  const content = useMemo<ReactNode>(() => {
    if (language === "terminal") {
      return lines.map((line, idx) => (
        <span key={idx}>
          {highlightTerminalLine(line, idx)}
          {idx < lines.length - 1 ? "\n" : ""}
        </span>
      ));
    }
    const tokens = tokenizeCode(code, language);
    return tokens.map((tok, idx) =>
      tok.kind === "plain" ? (
        tok.text
      ) : (
        <span key={idx} className={TOKEN_CLASS[tok.kind]}>
          {tok.text}
        </span>
      ),
    );
  }, [code, language, lines]);

  return (
    <div className={`${styles.shell} ${styles.blockShell}`}>
      {showLineNumbers ? (
        <div className={styles.blockGrid}>
          <div className={styles.blockGutter} aria-hidden="true">
            {lines.map((_, idx) => (
              <span key={idx} className={styles.blockLineNum}>
                {idx + 1}
              </span>
            ))}
          </div>
          <pre className={styles.blockPre}>
            <code>{content}</code>
          </pre>
        </div>
      ) : (
        <pre className={styles.blockPre}>
          <code>{content}</code>
        </pre>
      )}
    </div>
  );
}
