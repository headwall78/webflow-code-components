import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeFetch } from "../../../test/fixtures";
import { OvernightReport } from "./OvernightReport";

describe("OvernightReport", () => {
  it("asks for a token instead of calling the API without one", () => {
    const fetchMock = vi.fn(fakeFetch());
    vi.stubGlobal("fetch", fetchMock);
    render(<OvernightReport />);

    expect(screen.getByText(/Add a Synoptic public token/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads station data and shows the report", async () => {
    vi.stubGlobal("fetch", vi.fn(fakeFetch()));
    render(<OvernightReport token="test-token" />);

    expect(screen.getByText("Reading the stations…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Overnight" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "New snow & precipitation" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Temperature chart station" })).toBeInTheDocument();
  });

  it("shows Synoptic's error message when it rejects the request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ SUMMARY: { RESPONSE_CODE: 2, RESPONSE_MESSAGE: "Invalid token." } })),
    );
    render(<OvernightReport token="bad-token" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Station data unavailable: Invalid token.");
  });
});
