import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../frontend/src/App";

describe("App smoke test", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the hoot. brand mark and default Today workspace heading", () => {
    render(React.createElement(App));
    expect(screen.getAllByRole("button", { name: "hoot." }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
  });
});
