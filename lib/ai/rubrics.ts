export const difficultyRubrics = {
  EASY: {
    concepts: "One familiar concept and a direct implementation; avoid tricky edge cases beyond normal input validation.",
    complexity: "A straightforward linear-time or linear-space solution is appropriate; no optimization insight should be required.",
    inputScale: "Small inputs that can be handled comfortably with a simple loop or basic data structure.",
    hiddenTests: "Use 3–6 bounded hidden cases covering ordinary input, a boundary, and a simple edge case.",
  },
  INTERMEDIATE: {
    concepts: "Combine a small number of standard data structures or algorithmic ideas; require deliberate handling of edge cases.",
    complexity: "Candidates should identify an efficient approach, commonly O(n log n) time or O(n) time with bounded auxiliary space.",
    inputScale: "Moderate inputs large enough to discourage obviously quadratic work when a standard efficient solution exists.",
    hiddenTests: "Use 4–8 bounded hidden cases covering normal, boundary, duplicate, and adversarial-but-valid input.",
  },
  HARD: {
    concepts: "Require a non-obvious algorithmic insight or careful interaction between multiple standard concepts.",
    complexity: "State constraints that make the intended time and space complexity meaningful and assessable.",
    inputScale: "Bounded larger inputs appropriate to the stated algorithm and the existing Judge0 resource limits.",
    hiddenTests: "Use 6–12 bounded hidden cases covering structural edge cases and inputs that distinguish inefficient approaches.",
  },
} as const;
