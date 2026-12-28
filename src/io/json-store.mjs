import fs from 'node:fs/promises';
import path from 'node:path';
import { toPosixPath } from '../config/paths.mjs';

export async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readText(filePath) {
  return fs.readFile(filePath, 'utf8');
}

export async function readJson(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${filePath}: ${error.message}`, { cause: error });
  }
}

export async function writeText(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const normalized = content.endsWith('\n') ? content : `${content}\n`;
  await fs.writeFile(filePath, normalized.replaceAll('\r\n', '\n'), 'utf8');
}

export async function writeJson(filePath, value) {
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  await writeText(filePath, serialized);
}

/**
 * Deterministically discovers all files matching `fileName` under `baseDir`.
 * Returns objects with absolute path and POSIX path relative to rootDir.
 */
export async function discoverFilesByName(baseDir, rootDir, fileName) {
  const results = [];

  async function walk(currentDir) {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name === fileName) {
        results.push({
          absolutePath: fullPath,
          relativePath: toPosixPath(path.relative(rootDir, fullPath)),
        });
      }
    }
  }

  await walk(baseDir);
  results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return results;
}

export async function discoverManifestFiles(componentsDir, rootDir) {
  return discoverFilesByName(componentsDir, rootDir, 'manifest.json');
}

export async function discoverBlueprintFiles(blueprintsDir, rootDir) {
  return discoverFilesByName(blueprintsDir, rootDir, 'blueprint.json');
}

export async function discoverSkillFiles(skillsDir, rootDir) {
  return discoverFilesByName(skillsDir, rootDir, 'SKILL.md');
}
