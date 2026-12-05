import { spawn } from "node:child_process";

const DOCKER_BIN = process.env.DOCKER_BIN || "docker";

function dockerInfo(format) {
  return new Promise((resolve) => {
    const child = spawn(DOCKER_BIN, ["info", "--format", format], {
      stdio: ["ignore", "pipe", "ignore"],
      shell: false,
      windowsHide: true,
    });
    let output = "";
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(null);
    }, 10_000);
    child.stdout.on("data", (chunk) => {
      if (output.length + chunk.length > 32_768) {
        child.kill("SIGKILL");
        finish(null);
        return;
      }
      output += chunk.toString("utf8");
    });
    child.on("error", () => finish(null));
    child.on("close", (code) => finish(code === 0 ? output.trim() : null));
  });
}

/**
 * Candidate sandboxes must use the verified system Docker daemon with gVisor.
 * Rootless Docker currently fails to create the gVisor resource cgroup on our
 * Ubuntu host, so silently selecting it would make candidate execution fail.
 */
export async function assertProjectRunnerDockerReady() {
  const [runtimeText, securityText, cgroupDriver, cgroupVersion] = await Promise.all([
    dockerInfo("{{json .Runtimes}}"),
    dockerInfo("{{json .SecurityOptions}}"),
    dockerInfo("{{.CgroupDriver}}"),
    dockerInfo("{{.CgroupVersion}}"),
  ]);
  if (!runtimeText || !securityText || cgroupDriver !== "systemd" || cgroupVersion !== "2") return false;

  let runtimes;
  let securityOptions;
  try {
    runtimes = JSON.parse(runtimeText);
    securityOptions = JSON.parse(securityText);
  } catch {
    return false;
  }

  if (!runtimes || typeof runtimes !== "object" || !runtimes.runsc) return false;
  if (!Array.isArray(securityOptions)) return false;
  return !securityOptions.some(
    (option) => typeof option === "string" && option.toLowerCase() === "name=rootless",
  );
}
