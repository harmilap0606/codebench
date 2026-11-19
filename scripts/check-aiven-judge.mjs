try {
  const base = process.env.JUDGE0_URL;
  const token = process.env.JUDGE0_AUTH_TOKEN;

  if (!base || !token) {
    throw new Error("Judge0 URL or authentication token is missing.");
  }

  const response = await fetch(
    base.replace(/\/$/, "") + "/languages",
    {
      headers: { "X-Auth-Token": token },
      signal: AbortSignal.timeout(15000)
    }
  );

  console.log("Authenticated Judge0 HTTP status:", response.status);

  if (!response.ok) {
    throw new Error("Judge0 rejected the authenticated request.");
  }

  const languages = await response.json();

  if (!Array.isArray(languages)) {
    throw new Error("Unexpected language-list response.");
  }

  for (const [label, variable, expectedName, required] of [
    ["Python", "JUDGE0_PYTHON_ID", /python/i, true],
    ["JavaScript", "JUDGE0_JAVASCRIPT_ID", /javascript/i, true],
    ["TypeScript", "JUDGE0_TYPESCRIPT_ID", /typescript/i, false],
    ["C", "JUDGE0_C_ID", /^C(?:\s|\()/i, false],
    ["C++", "JUDGE0_CPP_ID", /C\+\+/i, false],
    ["C#", "JUDGE0_CSHARP_ID", /C#|C Sharp/i, false],
    ["Java", "JUDGE0_JAVA_ID", /^Java(?:\s|\()/i, false],
    ["Go", "JUDGE0_GO_ID", /\bGo\b/i, false],
    ["Rust", "JUDGE0_RUST_ID", /rust/i, false],
    ["Kotlin", "JUDGE0_KOTLIN_ID", /kotlin/i, false],
    ["PHP", "JUDGE0_PHP_ID", /php/i, false],
    ["Swift", "JUDGE0_SWIFT_ID", /swift/i, false],
    ["SQL", "JUDGE0_SQL_ID", /sql.*sqlite|sqlite.*sql/i, false]
  ]) {
    const rawId = process.env[variable]?.trim();
    if (!rawId) {
      if (required) throw new Error(label + " language ID is required.");
      console.log(label + " language ID is not configured; assessment execution is unavailable.");
      continue;
    }
    const id = Number(rawId);
    const match = languages.find(language => language.id === id && expectedName.test(language.name));

    if (!Number.isInteger(id) || id <= 0 || !match) {
      throw new Error(label + " language ID is missing or unavailable.");
    }

    console.log(label + " configured language:", match.id, match.name);
  }

  console.log("PASS: Judge0 authentication and configured language IDs checked.");
  console.log("No code executed. No worker started.");
} catch (error) {
  if (error?.constructor === Error) {
    console.error(error.message);
  } else {
    console.error("Judge0 connection check failed. Private details omitted.");
  }
  process.exitCode = 1;
}
