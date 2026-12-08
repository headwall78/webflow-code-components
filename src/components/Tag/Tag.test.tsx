import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tag } from "./Tag";

describe("Tag", () => {
  it("shows its label", () => {
    render(<Tag label="Haunted" />);
    expect(screen.getByText("Haunted")).toBeInTheDocument();
  });

  it("defaults to the Light variant", () => {
    render(<Tag label="Haunted" />);
    expect(screen.getByText("Haunted")).toHaveClass("tag", "tag--light");
  });

  it.each(["Light", "Dark", "Outline"] as const)("applies the %s variant class", (variant) => {
    render(<Tag label="Haunted" variant={variant} />);
    expect(screen.getByText("Haunted")).toHaveClass(`tag--${variant.toLowerCase()}`);
  });
});
