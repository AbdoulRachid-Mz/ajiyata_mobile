import path from "node:path";
import { pathToFileURL } from "node:url";
import { stat } from "node:fs/promises";

const projectRoot = process.cwd();

async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const resolved = path.resolve(projectRoot, "src", specifier.slice(2));
    const candidates = [
      resolved,
      `${resolved}.ts`,
      `${resolved}.tsx`,
      `${resolved}.js`,
      `${resolved}.mjs`,
      path.join(resolved, "index.ts"),
      path.join(resolved, "index.tsx"),
      path.join(resolved, "index.js"),
      path.join(resolved, "index.mjs"),
    ];
    for (const candidate of candidates) {
      if (await isFile(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
  }
  return nextResolve(specifier, context);
}


