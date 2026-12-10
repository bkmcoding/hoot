import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_STYLES_DIR = path.resolve("frontend/src/styles");
const DEFAULT_TOKENS_PATH = path.join(DEFAULT_STYLES_DIR, "tokens.css");

function stripCommentsPreservingLines(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, " "),
  );
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function findRootRanges(cssWithoutComments) {
  const ranges = [];
  for (const match of cssWithoutComments.matchAll(/:root\s*\{[\s\S]*?\}/g)) {
    ranges.push({
      start: match.index,
      end: match.index + match[0].length,
      block: match[0],
    });
  }
  return ranges;
}

function isInsideRanges(index, ranges) {
  return ranges.some((range) => index >= range.start && index < range.end);
}

export function collectRootTokens(css) {
  const cssWithoutComments = stripCommentsPreservingLines(css);
  const tokens = new Map();
  for (const range of findRootRanges(cssWithoutComments)) {
    for (const match of range.block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      tokens.set(match[1], match[2].trim());
    }
  }
  return tokens;
}

export function lintDesignTokens(css, externalTokens = null) {
  const violations = [];
  const cssWithoutComments = stripCommentsPreservingLines(css);
  const rootRanges = findRootRanges(cssWithoutComments);
  const localTokens = collectRootTokens(css);
  const definedTokens = externalTokens
    ? new Map([...externalTokens, ...localTokens])
    : localTokens;

  const colorTokenCount = [...definedTokens.values()].filter((value) =>
    /^(?:#(?:[0-9a-fA-F]{3,8})|rgba?\()/.test(value) || /rgba?\(/.test(value),
  ).length;

  for (const match of cssWithoutComments.matchAll(/rgba?\(/g)) {
    if (!isInsideRanges(match.index, rootRanges)) {
      violations.push({
        rule: "raw-rgba",
        line: lineOf(cssWithoutComments, match.index),
        message: "Raw rgb()/rgba() is only allowed inside the :root token layer.",
      });
    }
  }

  for (const match of cssWithoutComments.matchAll(
    /(?:[:\s,(])(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))(?=[\s,;)])/g,
  )) {
    const hexIndex = match.index + match[0].indexOf(match[1]);
    if (!isInsideRanges(hexIndex, rootRanges)) {
      violations.push({
        rule: "raw-hex",
        line: lineOf(cssWithoutComments, hexIndex),
        message: `Raw hex color ${match[1]} is only allowed inside the :root token layer.`,
      });
    }
  }

  for (const match of cssWithoutComments.matchAll(
    /var\(\s*(--[\w-]+)(?:\s*,[^)]*)?\)/g,
  )) {
    const token = match[1];
    if (!definedTokens.has(token)) {
      violations.push({
        rule: "undefined-token",
        line: lineOf(cssWithoutComments, match.index),
        message: `${token} is referenced but not defined in :root tokens.`,
      });
    }
  }

  return {
    violations,
    tokenCount: colorTokenCount,
  };
}

function collectCssFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCssFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".css")) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

export function lintStylesDirectory(
  stylesDir = DEFAULT_STYLES_DIR,
  tokensPath = path.join(stylesDir, "tokens.css"),
) {
  const tokensCss = fs.readFileSync(tokensPath, "utf8");
  const rootTokens = collectRootTokens(tokensCss);
  const cssFiles = collectCssFiles(stylesDir);
  const fileResults = [];
  const allViolations = [];

  for (const filePath of cssFiles) {
    const css = fs.readFileSync(filePath, "utf8");
    const isTokensFile = path.resolve(filePath) === path.resolve(tokensPath);
    const inputCss = isTokensFile
      ? css
      : stripCommentsPreservingLines(css).replace(/:root\b/g, ".__disallowed_root");
    const { violations } = lintDesignTokens(inputCss, rootTokens);
    fileResults.push({ filePath, violations });
    for (const v of violations) {
      allViolations.push({ ...v, filePath });
    }
  }

  const colorTokenCount = [...rootTokens.values()].filter(
    (value) => /^#(?:[0-9a-fA-F]{3,8})$/.test(value) || /rgba?\(/.test(value),
  ).length;

  return {
    violations: allViolations,
    files: fileResults,
    tokenCount: colorTokenCount,
    totalTokenCount: rootTokens.size,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const targetArg = process.argv[2];
  const resolvedTarget = targetArg ? path.resolve(targetArg) : DEFAULT_STYLES_DIR;
  const stat = fs.statSync(resolvedTarget);

  if (stat.isDirectory()) {
    const tokensPath = fs.existsSync(path.join(resolvedTarget, "tokens.css"))
      ? path.join(resolvedTarget, "tokens.css")
      : DEFAULT_TOKENS_PATH;
    const { violations, files, tokenCount, totalTokenCount } = lintStylesDirectory(
      resolvedTarget,
      tokensPath,
    );

    if (violations.length) {
      console.error(
        `Design token lint failed with ${violations.length} violation(s):`,
      );
      for (const violation of violations) {
        console.error(
          `  ${path.relative(process.cwd(), violation.filePath)}:${violation.line}: ${violation.rule} - ${violation.message}`,
        );
      }
      process.exitCode = 1;
    } else {
      console.log(
        `Design token lint passed (${files.length} CSS file(s), ${tokenCount} color token(s), ${totalTokenCount} total token(s)).`,
      );
    }
  } else {
    const css = fs.readFileSync(resolvedTarget, "utf8");
    const { violations, tokenCount } = lintDesignTokens(css);

    if (violations.length) {
      console.error(
        `Design token lint failed with ${violations.length} violation(s):`,
      );
      for (const violation of violations) {
        console.error(
          `  ${resolvedTarget}:${violation.line}: ${violation.rule} - ${violation.message}`,
        );
      }
      process.exitCode = 1;
    } else {
      console.log(`Design token lint passed (${tokenCount} color token(s)).`);
    }
  }
}
