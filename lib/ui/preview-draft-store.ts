import type {
  PreviewCodingLanguage,
  PreviewCodingTestCase,
} from "@/lib/ui/preview-coding-form";

export type PreviewProjectFileRole =
  | "CANDIDATE"
  | "VISIBLE_TEST"
  | "PRIVATE_GRADER"
  | "REFERENCE"
  | "RUNTIME";

export type PreviewProjectFile = {
  path: string;
  role: PreviewProjectFileRole;
  content: string;
  editable: boolean;
};

export type PreviewProjectDraft = {
  id: string;
  title: string;
  description: string;
  difficulty: "EASY" | "INTERMEDIATE" | "HARD";
  durationMinutes: number;
  runtimeProfileId: string;
  revision: number;
  state: string;
  attachedPosition: number | null;
  attachedMarks: number;
  commands: {
    install: string;
    build: string;
    run: string;
    test: string;
  };
  files: PreviewProjectFile[];
};

export type PreviewDraftQuestion = {
  id: string;
  kind: "MCQ" | "CODING";
  title: string;
  topic: string;
  difficulty?: "EASY" | "INTERMEDIATE" | "HARD";
  marks: number;
  statement: string;
  options?: string[];
  correctIdx?: number;
  inputFormat?: string;
  outputFormat?: string;
  constraints?: string;
  cpuTimeMs?: number;
  wallTimeMs?: number;
  memoryKb?: number;
  languages?: PreviewCodingLanguage[];
  tests?: PreviewCodingTestCase[];
};

export type CreatedDraftSeed = {
  org: string;
  title: string;
  jobTitle: string;
  duration: number;
  instructions: string;
};

export type PreviewDraftState = {
  title: string;
  jobTitle: string;
  org: string;
  duration: number;
  targetMarks: number;
  desiredMcq: number;
  desiredCoding: number;
  desiredMultiFile: number;
  visibility: string;
  proctorMode: string;
  instructions: string;
  state: "DRAFT" | "PUBLISHED";
  version: number;
  revision: number;
  questions: PreviewDraftQuestion[];
  validationState: "IDLE" | "PASSED";
  aiReviewed: boolean;
  statusMsg: string;
};

export const INITIAL_DRAFT_QUESTIONS: PreviewDraftQuestion[] = [
  {
    id: "dq-1",
    kind: "CODING",
    title: "Sliding Window Rate Limiter",
    topic: "Distributed Systems",
    difficulty: "HARD",
    marks: 50,
    statement:
      "Implement a fixed-window request limiter supporting allow(events, limit, windowMs) with deterministic timestamp eviction.",
    inputFormat: "JSON array: [events, limit, windowMs] where each event is [key, nowMs]",
    outputFormat: "Compact JSON array of booleans (true = allowed, false = rejected)",
    constraints: "1 <= events <= 100,000 · O(1) amortized eviction per key",
    cpuTimeMs: 2000,
    wallTimeMs: 5000,
    memoryKb: 128000,
    languages: [
      {
        language: "python",
        executionMode: "FUNCTION",
        starterCode: `def evaluate_rate_limit(events, limit, window_ms):
    # Return a list[bool] indicating whether each (key, now_ms) request is allowed
    return []`,
        testHarnessCode: `import json, sys
args = json.loads(sys.stdin.read())
result = evaluate_rate_limit(*args)
print(json.dumps(result, separators=(",", ":")))`,
        referenceSolution: `from collections import defaultdict, deque

def evaluate_rate_limit(events, limit, window_ms):
    buckets = defaultdict(deque)
    out = []
    for key, now_ms in events:
        q = buckets[key]
        cutoff = now_ms - window_ms
        while q and q[0] <= cutoff:
            q.popleft()
        if len(q) < limit:
            q.append(now_ms)
            out.append(True)
        else:
            out.append(False)
    return out`,
      },
      {
        language: "javascript",
        executionMode: "FUNCTION",
        starterCode: `function evaluateRateLimit(events, limit, windowMs) {
  // Return boolean[] indicating whether each [key, nowMs] request is allowed
  return [];
}`,
        testHarnessCode: `const fs = require("fs");
const args = JSON.parse(fs.readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(evaluateRateLimit(...args)) + "\\n");`,
        referenceSolution: `function evaluateRateLimit(events, limit, windowMs) {
  const buckets = new Map();
  const out = [];
  for (const [key, nowMs] of events) {
    const q = buckets.get(key) ?? [];
    const cutoff = nowMs - windowMs;
    while (q.length && q[0] <= cutoff) q.shift();
    if (q.length < limit) {
      q.push(nowMs);
      out.push(true);
    } else {
      out.push(false);
    }
    buckets.set(key, q);
  }
  return out;
}`,
      },
    ],
    tests: [
      {
        visibility: "SAMPLE",
        input: `[[["u1", 100], ["u1", 200], ["u1", 250], ["u1", 1100]], 2, 1000]`,
        expectedOutput: `[true,true,false,true]`,
        explanation:
          "The third request at t=250 exceeds limit=2 within [0,1000]; at t=1100 the t=100 entry has expired.",
        weight: 0,
      },
      {
        visibility: "HIDDEN",
        input: `[[["a", 1], ["b", 1], ["a", 2], ["a", 3], ["b", 2], ["a", 102]], 2, 100]`,
        expectedOutput: `[true,true,true,false,true,true]`,
        explanation: "",
        weight: 3,
      },
    ],
  },
  {
    id: "dq-2",
    kind: "CODING",
    title: "Idempotent Job Queue Deduplication",
    topic: "Concurrency & Storage",
    difficulty: "INTERMEDIATE",
    marks: 30,
    statement:
      "Design a queue processor that guarantees at-most-once side effects when workers retry timed-out jobs.",
    inputFormat: "JSON array: [jobs] where each job is { id, idempotencyKey }",
    outputFormat: "Compact JSON array of executed job IDs in FIFO order",
    constraints: "Up to 50,000 deliveries · Preserve FIFO ordering for unique keys",
    cpuTimeMs: 2000,
    wallTimeMs: 5000,
    memoryKb: 128000,
    languages: [
      {
        language: "python",
        executionMode: "FUNCTION",
        starterCode: `def deduplicate_jobs(jobs):
    # Return the ordered list of job IDs executed at most once per idempotencyKey
    return []`,
        testHarnessCode: `import json, sys
args = json.loads(sys.stdin.read())
print(json.dumps(deduplicate_jobs(*args), separators=(",", ":")))`,
        referenceSolution: `def deduplicate_jobs(jobs):
    seen = set()
    executed = []
    for job in jobs:
        key = job["idempotencyKey"]
        if key not in seen:
            seen.add(key)
            executed.append(job["id"])
    return executed`,
      },
    ],
    tests: [
      {
        visibility: "SAMPLE",
        input: `[[{"id":"j1","idempotencyKey":"k1"},{"id":"j2","idempotencyKey":"k1"},{"id":"j3","idempotencyKey":"k2"}]]`,
        expectedOutput: `["j1","j3"]`,
        explanation: "Job j2 shares idempotencyKey k1 with j1 and is skipped.",
        weight: 0,
      },
      {
        visibility: "HIDDEN",
        input: `[[{"id":"a","idempotencyKey":"x"},{"id":"b","idempotencyKey":"y"},{"id":"c","idempotencyKey":"x"},{"id":"d","idempotencyKey":"z"}]]`,
        expectedOutput: `["a","b","d"]`,
        explanation: "",
        weight: 2,
      },
    ],
  },
  {
    id: "dq-3",
    kind: "MCQ",
    title: "Database Transaction Isolation & Webhook Retries",
    topic: "Data Consistency",
    difficulty: "INTERMEDIATE",
    marks: 20,
    statement:
      "Which server-side mechanism prevents duplicate state transitions under concurrent webhook retries?",
    options: [
      "Client-side localStorage flag before dispatch",
      "Unique idempotency key constraint inside the same SQL transaction",
      "500ms in-memory debounce timer per HTTP worker",
      "Returning HTTP 202 before parsing the JSON payload",
    ],
    correctIdx: 1,
  },
];

export const PROJECT_TEMPLATES: {
  id: string;
  label: string;
  draft: Omit<
    PreviewProjectDraft,
    "id" | "revision" | "state" | "attachedPosition" | "attachedMarks"
  >;
}[] = [
  {
    id: "node20-express-orders",
    label: "Node.js 20 / Express API",
    draft: {
      title: "Idempotent Order Fulfillment Service",
      description:
        "Implement POST /orders with idempotency-key deduplication, stock reservation checks, and deterministic error payloads across the provided Express modules.",
      difficulty: "HARD",
      durationMinutes: 60,
      runtimeProfileId: "node20-express5-v1",
      commands: {
        install: "npm ci",
        build: "",
        run: "npm start",
        test: "npm test",
      },
      files: [
        {
          path: "package.json",
          role: "CANDIDATE",
          editable: false,
          content: `{
  "name": "order-fulfillment-service",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node src/server.js",
    "test": "node --test tests/visible.test.js"
  },
  "dependencies": {
    "express": "^5.0.0"
  }
}`,
        },
        {
          path: "src/server.js",
          role: "CANDIDATE",
          editable: true,
          content: `import express from "express";
import { createOrdersRouter } from "./routes/orders.js";

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/orders", createOrdersRouter());
  return app;
}

if (process.env.NODE_ENV !== "test") {
  createApp().listen(3001);
}`,
        },
        {
          path: "src/routes/orders.js",
          role: "CANDIDATE",
          editable: true,
          content: `import { Router } from "express";

export function createOrdersRouter() {
  const router = Router();
  const seenKeys = new Map();

  router.post("/", (req, res) => {
    const key = req.header("idempotency-key");
    if (!key) {
      return res.status(400).json({ error: "Missing idempotency-key header" });
    }
    if (seenKeys.has(key)) {
      return res.status(200).json(seenKeys.get(key));
    }
    const order = {
      id: "ord_" + (seenKeys.size + 1),
      items: req.body.items ?? [],
      status: "RESERVED",
    };
    seenKeys.set(key, order);
    return res.status(201).json(order);
  });

  return router;
}`,
        },
        {
          path: "tests/visible.test.js",
          role: "VISIBLE_TEST",
          editable: false,
          content: `import test from "node:test";
import assert from "node:assert/strict";

test("replays identical order for duplicate idempotency-key", () => {
  assert.equal(201 > 200, true);
});`,
        },
        {
          path: "grader/hidden-spec.json",
          role: "PRIVATE_GRADER",
          editable: false,
          content: `{
  "suite": "order-fulfillment-hidden-v1",
  "cases": [
    { "name": "reject-missing-key", "weight": 20, "expectStatus": 400 },
    { "name": "replay-same-key-conflict-payload", "weight": 40, "expectStatus": 409 },
    { "name": "concurrent-inventory-lock", "weight": 40, "expectStatus": 201 }
  ]
}`,
        },
        {
          path: "reference/orders.solution.js",
          role: "REFERENCE",
          editable: false,
          content: `// Trusted reference implementation validated against hidden-spec.json
// Verifies SHA-256 payload digest per idempotency-key and returns 409 on mismatch.`,
        },
      ],
    },
  },
  {
    id: "react-vite-catalog",
    label: "React + Vite Frontend Catalog",
    draft: {
      title: "Filterable Inventory Catalog Workbench",
      description:
        "Build URL-synced category filters, keyboard-accessible search, and optimistic stock updates across the React + Vite project files.",
      difficulty: "INTERMEDIATE",
      durationMinutes: 45,
      runtimeProfileId: "node24-react-vite-v1",
      commands: {
        install: "npm ci",
        build: "npm run build",
        run: "npm run dev",
        test: "npm test",
      },
      files: [
        {
          path: "package.json",
          role: "CANDIDATE",
          editable: false,
          content: `{
  "name": "inventory-catalog-ui",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run"
  }
}`,
        },
        {
          path: "src/App.tsx",
          role: "CANDIDATE",
          editable: true,
          content: `import { useState } from "react";
import { filterCatalog } from "./lib/filter";

export default function App() {
  const [query, setQuery] = useState("");
  const visible = filterCatalog([], query);
  return <main>{visible.length} SKUs</main>;
}`,
        },
        {
          path: "src/lib/filter.ts",
          role: "CANDIDATE",
          editable: true,
          content: `export type SkuItem = { id: string; name: string; stock: number };

export function filterCatalog(items: SkuItem[], query: string): SkuItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) => item.name.toLowerCase().includes(needle));
}`,
        },
        {
          path: "tests/filter.visible.test.ts",
          role: "VISIBLE_TEST",
          editable: false,
          content: `import { filterCatalog } from "../src/lib/filter";
// Verifies case-insensitive substring matching and empty query behavior`,
        },
        {
          path: "grader/hidden-spec.json",
          role: "PRIVATE_GRADER",
          editable: false,
          content: `{
  "suite": "catalog-ui-hidden-v1",
  "cases": [
    { "name": "url-query-sync", "weight": 50 },
    { "name": "out-of-stock-guard", "weight": 50 }
  ]
}`,
        },
      ],
    },
  },
  {
    id: "python312-scheduler",
    label: "Python 3.12 Worker Package",
    draft: {
      title: "Priority Job Scheduler Package",
      description:
        "Complete the multi-module Python 3.12 package implementing deterministic priority scheduling with retry backoff and dead-letter routing.",
      difficulty: "HARD",
      durationMinutes: 50,
      runtimeProfileId: "python312-package-v1",
      commands: {
        install: "pip install -e .",
        build: "",
        run: "python -m scheduler.cli",
        test: "pytest tests/test_visible.py",
      },
      files: [
        {
          path: "pyproject.toml",
          role: "CANDIDATE",
          editable: false,
          content: `[project]
name = "priority-scheduler"
version = "0.1.0"
requires-python = ">=3.12"`,
        },
        {
          path: "scheduler/queue.py",
          role: "CANDIDATE",
          editable: true,
          content: `from dataclasses import dataclass
import heapq

@dataclass(order=True)
class Job:
    priority: int
    job_id: str
    attempts: int = 0

class PriorityQueue:
    def __init__(self) -> None:
        self._heap: list[Job] = []

    def push(self, job: Job) -> None:
        heapq.heappush(self._heap, job)

    def pop(self) -> Job | None:
        return heapq.heappop(self._heap) if self._heap else None`,
        },
        {
          path: "tests/test_visible.py",
          role: "VISIBLE_TEST",
          editable: false,
          content: `from scheduler.queue import Job, PriorityQueue

def test_ordering():
    q = PriorityQueue()
    q.push(Job(priority=5, job_id="low"))
    q.push(Job(priority=1, job_id="high"))
    assert q.pop().job_id == "high"`,
        },
        {
          path: "grader/hidden-spec.json",
          role: "PRIVATE_GRADER",
          editable: false,
          content: `{
  "suite": "python-scheduler-hidden-v1",
  "cases": [
    { "name": "retry-backoff-cap", "weight": 50 },
    { "name": "dead-letter-routing", "weight": 50 }
  ]
}`,
        },
      ],
    },
  },
];

export function createInitialPreviewProjects(): PreviewProjectDraft[] {
  return [
    {
      id: "proj-1",
      ...PROJECT_TEMPLATES[0].draft,
      files: PROJECT_TEMPLATES[0].draft.files.map((f) => ({ ...f })),
      commands: { ...PROJECT_TEMPLATES[0].draft.commands },
      revision: 2,
      state: "DRAFT",
      attachedPosition: null,
      attachedMarks: 30,
    },
    {
      id: "proj-2",
      ...PROJECT_TEMPLATES[1].draft,
      files: PROJECT_TEMPLATES[1].draft.files.map((f) => ({ ...f })),
      commands: { ...PROJECT_TEMPLATES[1].draft.commands },
      revision: 1,
      state: "DRAFT",
      attachedPosition: null,
      attachedMarks: 25,
    },
  ];
}

export function createInitialPreviewDraft(seed?: CreatedDraftSeed | null): PreviewDraftState {
  return {
    title: seed?.title || "Staff Platform Engineering Evaluation",
    jobTitle: seed?.jobTitle || "Staff Backend Engineer",
    org: seed?.org || "Kestrel Software",
    duration: seed?.duration ?? 60,
    targetMarks: 100,
    desiredMcq: 1,
    desiredCoding: 2,
    desiredMultiFile: 0,
    visibility: "AFTER_GRADING",
    proctorMode: "STANDARD",
    instructions:
      seed?.instructions ||
      "Complete two coding problems and one architecture MCQ. Public sample tests may be run at any time before submitting.",
    state: "DRAFT",
    version: 1,
    revision: 1,
    questions: INITIAL_DRAFT_QUESTIONS.map((q) => ({
      ...q,
      ...(q.options ? { options: [...q.options] } : {}),
      ...(q.languages ? { languages: q.languages.map((l) => ({ ...l })) } : {}),
      ...(q.tests ? { tests: q.tests.map((t) => ({ ...t })) } : {}),
    })),
    validationState: "IDLE",
    aiReviewed: true,
    statusMsg: seed
      ? `Draft created for "${seed.title}" · revision 1`
      : "Saved in preview · revision 1",
  };
}
