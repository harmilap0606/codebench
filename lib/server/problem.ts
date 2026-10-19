import "server-only";
import type { PublicProblem } from "../contracts";
// Original starter exercise. Private grading fixtures must never enter client imports.
export const problem: PublicProblem = {
  id: "pair-total-v1", title: "Pair total", difficulty: "Easy", topic: "Standard input / output",
  description: "A payment service receives two signed integer adjustments. Read both values and print their combined total.",
  inputFormat: "One line containing two space-separated integers, a and b.",
  outputFormat: "Print one integer: a + b. Do not print prompts or other text.",
  constraints: ["−1,000,000,000 ≤ a, b ≤ 1,000,000,000", "Exactly two integers are provided."],
  examples: [
    { input: "3 7\n", output: "10\n", explanation: "The two adjustments combine to 10." },
    { input: "-4 9\n", output: "5\n", explanation: "Negative adjustments reduce the total." }
  ],
  starters: {
    python: "import sys\n\nvalues = sys.stdin.read().split()\na, b = map(int, values)\n\n# Print the combined total.\n",
    javascript: "const fs = require('fs');\nconst [a, b] = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\n\n// Print the combined total.\n"
  }
};
export const fixtures = [
  { input: "3 7\n", expected: "10\n", visible: true },
  { input: "-4 9\n", expected: "5\n", visible: true },
  { input: "0 0\n", expected: "0\n", visible: false },
  { input: "-12 -30\n", expected: "-42\n", visible: false },
  { input: "1000000000 1000000000\n", expected: "2000000000\n", visible: false },
  { input: "-1000000000 999999999\n", expected: "-1\n", visible: false }
];
