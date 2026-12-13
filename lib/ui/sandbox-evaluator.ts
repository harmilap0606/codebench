export type ArenaChallengeId = "rate-limiter" | "lru-evict" | "topo-deps";

export type ArenaCaseResult = {
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  durationMs: number;
};

export type ArenaRunResult = {
  ok: boolean;
  passedCount: number;
  totalCount: number;
  totalMs: number;
  compileError: string | null;
  cases: ArenaCaseResult[];
};

export type ArenaChallenge = {
  id: ArenaChallengeId;
  label: string;
  file: string;
  runtime: string;
  kicker: string;
  title: string;
  desc: string;
  fnName: string;
  starterCode: string;
  brokenCode: string;
  solutionCode: string;
  tests: Array<{
    name: string;
    args: unknown[];
    expected: unknown;
  }>;
};

export const ARENA_CHALLENGES: ArenaChallenge[] = [
  {
    id: "rate-limiter",
    label: "Rate Limiter",
    file: "rate_limiter.js",
    runtime: "Live JS Sandbox / Browser Evaluator",
    kicker: "01 / LIVE PLAYABLE CHALLENGE",
    title: "Edit real code & beat the test suite.",
    desc: "Return how many requests are allowed within a fixed token bucket capacity (clamp negative elapsed time to 0 and never exceed limit).",
    fnName: "allowBurst",
    starterCode: [
      "function allowBurst(tokens, limit, elapsedSec, rate, cost) {",
      "  const dt = Math.max(0, elapsedSec);",
      "  const refilled = Math.min(limit, tokens + dt * rate);",
      "  if (refilled < cost) return { ok: false, left: refilled };",
      "  return { ok: true, left: refilled - cost };",
      "}",
    ].join("\n"),
    brokenCode: [
      "function allowBurst(tokens, limit, elapsedSec, rate, cost) {",
      "  // BUG: forgot limit cap and clock-skew clamp!",
      "  const refilled = tokens + elapsedSec * rate;",
      "  if (refilled < cost) return { ok: false, left: refilled };",
      "  return { ok: true, left: refilled - cost };",
      "}",
    ].join("\n"),
    solutionCode: [
      "function allowBurst(tokens, limit, elapsedSec, rate, cost) {",
      "  const dt = Math.max(0, elapsedSec);",
      "  const refilled = Math.min(limit, tokens + dt * rate);",
      "  if (refilled < cost) return { ok: false, left: refilled };",
      "  return { ok: true, left: refilled - cost };",
      "}",
    ].join("\n"),
    tests: [
      {
        name: "Case 01 — Normal refill",
        args: [2, 10, 3, 2, 5],
        expected: { ok: true, left: 3 },
      },
      {
        name: "Case 02 — Burst ceiling cap",
        args: [8, 10, 5, 4, 3],
        expected: { ok: true, left: 7 },
      },
      {
        name: "Case 03 — Negative clock skew",
        args: [4, 10, -5, 2, 3],
        expected: { ok: true, left: 1 },
      },
      {
        name: "Case 04 — Insufficient tokens",
        args: [1, 10, 0, 2, 4],
        expected: { ok: false, left: 1 },
      },
    ],
  },
  {
    id: "lru-evict",
    label: "LRU Eviction",
    file: "lru_evict.js",
    runtime: "Live JS Sandbox / Browser Evaluator",
    kicker: "02 / CACHE EVICTION SPEC",
    title: "Simulate least-recently-used key order.",
    desc: "Given an array of key accesses and cache capacity, return the surviving keys ordered from oldest to most recently used.",
    fnName: "evictOrder",
    starterCode: [
      "function evictOrder(keys, cap) {",
      "  const map = new Map();",
      "  for (const k of keys) {",
      "    if (map.has(k)) map.delete(k);",
      "    map.set(k, true);",
      "    if (map.size > cap) {",
      "      map.delete(map.keys().next().value);",
      "    }",
      "  }",
      "  return Array.from(map.keys());",
      "}",
    ].join("\n"),
    brokenCode: [
      "function evictOrder(keys, cap) {",
      "  const map = new Map();",
      "  for (const k of keys) {",
      "    // BUG: forgets to refresh recency when key exists",
      "    map.set(k, true);",
      "    if (map.size > cap) map.delete(map.keys().next().value);",
      "  }",
      "  return Array.from(map.keys());",
      "}",
    ].join("\n"),
    solutionCode: [
      "function evictOrder(keys, cap) {",
      "  const map = new Map();",
      "  for (const k of keys) {",
      "    if (map.has(k)) map.delete(k);",
      "    map.set(k, true);",
      "    if (map.size > cap) {",
      "      map.delete(map.keys().next().value);",
      "    }",
      "  }",
      "  return Array.from(map.keys());",
      "}",
    ].join("\n"),
    tests: [
      {
        name: "Case 01 — Touch refreshes key",
        args: [["A", "B", "A", "C"], 2],
        expected: ["A", "C"],
      },
      {
        name: "Case 02 — Sequential eviction",
        args: [["X", "Y", "Z", "W"], 3],
        expected: ["Y", "Z", "W"],
      },
      {
        name: "Case 03 — Capacity 1",
        args: [["K1", "K2", "K3"], 1],
        expected: ["K3"],
      },
      {
        name: "Case 04 — Empty stream",
        args: [[], 3],
        expected: [],
      },
    ],
  },
  {
    id: "topo-deps",
    label: "Build Graph",
    file: "build_order.js",
    runtime: "Live JS Sandbox / Browser Evaluator",
    kicker: "03 / DEPENDENCY RESOLVER",
    title: "Detect cycles & return build depth.",
    desc: "Given packages and [pkg, dependsOn] edges, return the valid build sequence or 'CYCLE' when a circular dependency exists.",
    fnName: "resolveBuild",
    starterCode: [
      "function resolveBuild(nodes, edges) {",
      "  const indeg = new Map(nodes.map((n) => [n, 0]));",
      "  const adj = new Map(nodes.map((n) => [n, []]));",
      "  for (const [pkg, dep] of edges) {",
      "    adj.get(dep).push(pkg);",
      "    indeg.set(pkg, indeg.get(pkg) + 1);",
      "  }",
      "  const q = nodes.filter((n) => indeg.get(n) === 0);",
      "  const out = [];",
      "  while (q.length) {",
      "    const cur = q.shift();",
      "    out.push(cur);",
      "    for (const nxt of adj.get(cur)) {",
      "      indeg.set(nxt, indeg.get(nxt) - 1);",
      "      if (indeg.get(nxt) === 0) q.push(nxt);",
      "    }",
      "  }",
      '  return out.length === nodes.length ? out : "CYCLE";',
      "}",
    ].join("\n"),
    brokenCode: [
      "function resolveBuild(nodes, edges) {",
      "  // BUG: ignores circular dependency check",
      "  return [...nodes].reverse();",
      "}",
    ].join("\n"),
    solutionCode: [
      "function resolveBuild(nodes, edges) {",
      "  const indeg = new Map(nodes.map((n) => [n, 0]));",
      "  const adj = new Map(nodes.map((n) => [n, []]));",
      "  for (const [pkg, dep] of edges) {",
      "    adj.get(dep).push(pkg);",
      "    indeg.set(pkg, indeg.get(pkg) + 1);",
      "  }",
      "  const q = nodes.filter((n) => indeg.get(n) === 0);",
      "  const out = [];",
      "  while (q.length) {",
      "    const cur = q.shift();",
      "    out.push(cur);",
      "    for (const nxt of adj.get(cur)) {",
      "      indeg.set(nxt, indeg.get(nxt) - 1);",
      "      if (indeg.get(nxt) === 0) q.push(nxt);",
      "    }",
      "  }",
      '  return out.length === nodes.length ? out : "CYCLE";',
      "}",
    ].join("\n"),
    tests: [
      {
        name: "Case 01 — Linear chain",
        args: [["app", "ui", "core"], [["app", "ui"], ["ui", "core"]]],
        expected: ["core", "ui", "app"],
      },
      {
        name: "Case 02 — Circular dependency",
        args: [["a", "b"], [["a", "b"], ["b", "a"]]],
        expected: "CYCLE",
      },
      {
        name: "Case 03 — Independent modules",
        args: [["auth", "mail"], []],
        expected: ["auth", "mail"],
      },
      {
        name: "Case 04 — Single root",
        args: [["kernel"], []],
        expected: ["kernel"],
      },
    ],
  },
];

const FORBIDDEN_PATTERNS = [
  /\bwindow\b/,
  /\bdocument\b/,
  /\bfetch\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bXMLHttpRequest\b/,
  /\bprocess\b/,
  /\brequire\b/,
  /\bimport\s*\(/,
  /\bwhile\s*\(\s*true\s*\)/,
  /\bfor\s*\(\s*;\s*;\s*\)/,
];

function stableStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Safely evaluates user-authored JS challenge code against deterministic test cases.
 * Blocks DOM/network globals and returns crisp per-case diffs + microsecond timings.
 */
export function evaluateArenaChallenge(
  challenge: ArenaChallenge,
  sourceCode: string,
): ArenaRunResult {
  const code = sourceCode.trim();
  if (!code) {
    return {
      ok: false,
      passedCount: 0,
      totalCount: challenge.tests.length,
      totalMs: 0,
      compileError: `Empty buffer — define function ${challenge.fnName}(...).`,
      cases: [],
    };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(code)) {
      return {
        ok: false,
        passedCount: 0,
        totalCount: challenge.tests.length,
        totalMs: 0,
        compileError: "Sandbox guard: restricted global or infinite-loop construct blocked.",
        cases: [],
      };
    }
  }

  let fn: (...args: unknown[]) => unknown;
  try {
    const factory = new Function(
      `"use strict";\n${code}\nreturn typeof ${challenge.fnName} === "function" ? ${challenge.fnName} : null;`,
    );
    const compiled = factory();
    if (typeof compiled !== "function") {
      return {
        ok: false,
        passedCount: 0,
        totalCount: challenge.tests.length,
        totalMs: 0,
        compileError: `Expected function ${challenge.fnName}(...) to be defined.`,
        cases: [],
      };
    }
    fn = compiled as (...args: unknown[]) => unknown;
  } catch (err) {
    return {
      ok: false,
      passedCount: 0,
      totalCount: challenge.tests.length,
      totalMs: 0,
      compileError: err instanceof Error ? err.message : "Syntax error",
      cases: [],
    };
  }

  const cases: ArenaCaseResult[] = [];
  let passedCount = 0;
  let totalMs = 0;

  for (const tc of challenge.tests) {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    try {
      const clonedArgs = tc.args.map((a) =>
        typeof a === "object" && a !== null ? JSON.parse(JSON.stringify(a)) : a,
      );
      const actualVal = fn(...clonedArgs);
      const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
      const dur = Number(Math.max(0.05, t1 - t0).toFixed(2));
      totalMs += dur;

      const expectedStr = stableStringify(tc.expected);
      const actualStr = stableStringify(actualVal);
      const passed = expectedStr === actualStr;
      if (passed) passedCount++;

      cases.push({
        name: tc.name,
        passed,
        expected: expectedStr,
        actual: actualStr,
        durationMs: dur,
      });
    } catch (err) {
      const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
      const dur = Number(Math.max(0.05, t1 - t0).toFixed(2));
      totalMs += dur;
      cases.push({
        name: tc.name,
        passed: false,
        expected: stableStringify(tc.expected),
        actual: `ERR: ${err instanceof Error ? err.message : String(err)}`,
        durationMs: dur,
      });
    }
  }

  return {
    ok: passedCount === challenge.tests.length,
    passedCount,
    totalCount: challenge.tests.length,
    totalMs: Number(totalMs.toFixed(2)),
    compileError: null,
    cases,
  };
}
