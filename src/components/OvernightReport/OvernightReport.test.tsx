import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeFetch } from "../../../test/fixtures";
import { OvernightReport } from "./OvernightReport";

describe("OvernightReport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads station data and shows the report", async () => {
    vi.stubGlobal("fetch", vi.fn(fakeFetch()));
    render(<OvernightReport />);

    expect(screen.getByText("Reading the stations…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Overnight" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "New snow & precipitation" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Temperature chart station" })).toBeInTheDocument();
    // Gold Coast is the one tile, with snow totals and the precipitation gauge.
    expect(screen.getByText("Gold Coast")).toBeInTheDocument();
    expect(screen.getByText("Water")).toBeInTheDocument();
    expect(screen.queryByText("Olympic Valley base")).not.toBeInTheDocument();
  });

  it("says the stations are unavailable when every source fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    render(<OvernightReport />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Station data unavailable: Couldn't reach the weather stations.",
    );
  });
});
