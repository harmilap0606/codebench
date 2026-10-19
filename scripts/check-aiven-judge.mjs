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

  for (const [label, variable] of [
    ["Python", "JUDGE0_PYTHON_ID"],
    ["JavaScript", "JUDGE0_JAVASCRIPT_ID"]
  ]) {
    const id = Number(process.env[variable]);
    const match = languages.find(language => language.id === id);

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
