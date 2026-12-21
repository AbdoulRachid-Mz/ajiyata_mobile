// Cross-platform Gradle wrapper used by the release scripts.
// Sets NODE_ENV=production (remove the Expo config warning) and
// CMAKE_VERSION=4.1.2 (long-path-safe CMake/Ninja on Windows).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const androidDir = path.join(root, "android");
const args = process.argv.slice(2);
const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";

const child = spawn(gradlew, args, {
  cwd: androidDir,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    NODE_ENV: process.env.NODE_ENV || "production",
    CMAKE_VERSION: process.env.CMAKE_VERSION || "4.1.2",
  },
});

child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
