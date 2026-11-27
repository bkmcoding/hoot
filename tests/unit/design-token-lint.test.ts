import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  lintDesignTokens,
  lintStylesDirectory,
} from "../../tools/design-token-lint.mjs";

describe("design-token-lint", () => {
  it("accepts tokenized rgba and hex values inside :root", () => {
    const css = `
      :root {
        --bg-paper: #fffaf1;
        --overlay-backdrop: rgba(35, 32, 25, 0.42);
        --shadow-dialog: 0 20px 48px var(--overlay-backdrop);
      }

      dialog {
        background-color: var(--bg-paper);
        box-shadow: var(--shadow-dialog);
      }
    `;

    const result = lintDesignTokens(css);
    expect(result.violations).toEqual([]);
    expect(result.tokenCount).toBe(2);
  });

  it("reports raw rgba() outside :root", () => {
    const css = `
      :root {
        --overlay-backdrop: rgba(35, 32, 25, 0.42);
      }

      dialog {
        box-shadow: 0 20px 48px rgba(35, 32, 25, 0.42);
      }
    `;

    const result = lintDesignTokens(css);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0].rule).toBe("raw-rgba");
    expect(result.violations[0].line).toBe(7);
  });

  it("reports raw hex outside :root", () => {
    const css = `
      :root {
        --bg-paper: #fffaf1;
      }

      .card {
        background: #fffaf1;
      }
    `;

    const result = lintDesignTokens(css);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0].rule).toBe("raw-hex");
    expect(result.violations[0].line).toBe(7);
  });

  it("reports undefined var(--...) token references", () => {
    const css = `
      :root {
        --bg-paper: #fffaf1;
      }

      .card {
        color: var(--ink-missing);
      }
    `;

    const result = lintDesignTokens(css);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0].rule).toBe("undefined-token");
    expect(result.violations[0].line).toBe(7);
  });

  it("passes on frontend/src/styles directory", () => {
    const stylesDir = path.resolve("frontend/src/styles");
    const result = lintStylesDirectory(stylesDir);
    expect(result.violations).toEqual([]);
    expect(result.files.length).toBeGreaterThanOrEqual(2);
  });
});
