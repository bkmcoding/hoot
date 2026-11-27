import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../frontend/src/App";

describe("App smoke test", () => {
  it("renders the hoot. wordmark", () => {
    render(React.createElement(App));
    expect(screen.getByRole("heading", { name: "hoot." })).toBeInTheDocument();
  });
});
