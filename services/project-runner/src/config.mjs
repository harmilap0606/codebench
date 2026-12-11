export function runnerToken(env) {
  const token = env.PROJECT_RUNNER_TOKEN ?? "";
  if (token.length < 32) throw new Error("PROJECT_RUNNER_TOKEN must contain at least 32 characters.");
  return token;
}
