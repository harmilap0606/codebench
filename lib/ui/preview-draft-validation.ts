export interface PreviewDraftQuotaState {
  mcqCount: number;
  desiredMcq: number;
  codingCount: number;
  desiredCoding: number;
  multiFileCount: number;
  desiredMultiFile: number;
  totalMarks: number;
  targetMarks: number;
  aiReviewed: boolean;
}

export interface PreviewDraftValidationResult {
  valid: boolean;
  issues: string[];
  totalQuestions: number;
  remainingMarks: number;
}

export function validatePreviewDraft(
  state: PreviewDraftQuotaState,
): PreviewDraftValidationResult {
  const issues: string[] = [];
  const totalQuestions = state.mcqCount + state.codingCount + state.multiFileCount;
  const remainingMarks = state.targetMarks - state.totalMarks;

  if (totalQuestions === 0) {
    issues.push("Add at least one question before validating or publishing.");
  }

  if (state.mcqCount !== state.desiredMcq) {
    issues.push(
      `MCQ count is ${state.mcqCount} (settings target: ${state.desiredMcq}). Add/remove MCQs or update Desired MCQs in Edit settings.`,
    );
  }

  if (state.codingCount !== state.desiredCoding) {
    issues.push(
      `Coding count is ${state.codingCount} (settings target: ${state.desiredCoding}). Add/remove coding questions or update Desired Coding in Edit settings.`,
    );
  }

  if (state.multiFileCount !== state.desiredMultiFile) {
    issues.push(
      `Multi-file project count is ${state.multiFileCount} (settings target: ${state.desiredMultiFile}). Attach/detach multi-file projects or update Desired Multi-file in Edit settings.`,
    );
  }

  if (state.totalMarks > state.targetMarks) {
    issues.push(
      `Total question marks is ${state.totalMarks} pts, which exceeds Target marks (${state.targetMarks} pts) by ${state.totalMarks - state.targetMarks} pts. Lower question marks or increase Target marks in Edit settings.`,
    );
  } else if (state.totalMarks < state.targetMarks) {
    issues.push(
      `Total question marks is ${state.totalMarks} pts (Target marks: ${state.targetMarks} pts). Add ${remainingMarks} more pts across questions or lower Target marks in Edit settings.`,
    );
  }

  if (!state.aiReviewed) {
    issues.push("Review and confirm AI-generated questions before publishing.");
  }

  return {
    valid: issues.length === 0,
    issues,
    totalQuestions,
    remainingMarks,
  };
}

export function checkMarksBudget({
  currentTotalMarks,
  targetMarks,
  previousItemMarks = 0,
  nextItemMarks,
}: {
  currentTotalMarks: number;
  targetMarks: number;
  previousItemMarks?: number;
  nextItemMarks: number;
}): {
  ok: boolean;
  projectedTotal: number;
  maxAllowedForItem: number;
  error: string | null;
} {
  const cleanedNext = Number.isFinite(nextItemMarks) ? Math.round(nextItemMarks) : 0;
  const baseMarks = currentTotalMarks - previousItemMarks;
  const maxAllowedForItem = Math.max(0, targetMarks - baseMarks);
  const projectedTotal = baseMarks + cleanedNext;

  if (cleanedNext <= 0) {
    return {
      ok: false,
      projectedTotal,
      maxAllowedForItem,
      error: "Question marks must be greater than 0.",
    };
  }

  if (projectedTotal > targetMarks) {
    return {
      ok: false,
      projectedTotal,
      maxAllowedForItem,
      error: `Total marks would reach ${projectedTotal} pts, exceeding Target marks (${targetMarks} pts). Set marks to at most ${maxAllowedForItem} pts or raise Target marks in Edit settings.`,
    };
  }

  return {
    ok: true,
    projectedTotal,
    maxAllowedForItem,
    error: null,
  };
}
