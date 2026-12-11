import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// Shared guard used by browser specs: no horizontal overflow or clipped
// elements, and no WCAG 2.1 AA violations on the visible page.
export async function assertCleanLayoutAndA11y(
  page: Page,
  contextLabel: string
) {
  const overflow = await page.evaluate(() => {
    const clippedElements: Array<{
      tag: string;
      className: string;
      scrollWidth: number;
      clientWidth: number;
      text: string;
    }> = [];

    for (const el of document.querySelectorAll("*")) {
      if (!(el instanceof HTMLElement)) continue;
      if (el === document.documentElement || el === document.body) continue;
      if (el.classList.contains("sr-only")) continue;
      if (
        el.classList.contains("hoot-horizon-pointer") ||
        el.classList.contains("hoot-rhythm-today")
      ) {
        continue;
      }
      if (el.clientWidth <= 0 || el.clientHeight <= 0) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (style.overflowX === "auto" || style.overflowX === "scroll") continue;
      if (el.scrollWidth > el.clientWidth + 2) {
        clippedElements.push({
          tag: el.tagName.toLowerCase(),
          className: typeof el.className === "string" ? el.className : "",
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          text: (el.innerText || "").trim().slice(0, 60),
        });
      }
    }

    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      clippedElements: clippedElements.slice(0, 10),
    };
  });
  expect(
    overflow.scrollWidth,
    `Horizontal overflow detected on ${contextLabel}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
  ).toBeLessThanOrEqual(overflow.innerWidth);
  expect(
    overflow.clippedElements,
    `Element horizontal clipping detected on ${contextLabel}: ${JSON.stringify(overflow.clippedElements)}`
  ).toEqual([]);

  const axeResults = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    axeResults.violations,
    `Accessibility violations on ${contextLabel}: ${JSON.stringify(axeResults.violations, null, 2)}`
  ).toEqual([]);
}
