import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeFetch } from "../../../test/fixtures";
import { HourlyForecast } from "./HourlyForecast";

describe("HourlyForecast", () => {
  it("shows a loading note, then the hourly forecast", async () => {
    vi.stubGlobal("fetch", vi.fn(fakeFetch()));
    render(<HourlyForecast hoursShown={6} />);

    expect(screen.getByRole("heading", { name: "Hourly forecast" })).toBeInTheDocument();
    expect(screen.getByText("Loading the forecast…")).toBeInTheDocument();

    const list = await screen.findByRole("list", { name: "Hourly forecast" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(6);
    expect(within(list).getByText("Now")).toBeInTheDocument();
  });

  it("starts on Olympic Valley and switches to Alpine", async () => {
    const fetchMock = vi.fn(fakeFetch());
    vi.stubGlobal("fetch", fetchMock);
    render(<HourlyForecast />);

    const ov = screen.getByRole("button", { name: "Olympic Valley" });
    const alpine = screen.getByRole("button", { name: "Alpine" });
    expect(ov).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(alpine);

    expect(alpine).toHaveAttribute("aria-pressed", "true");
    expect(ov).toHaveAttribute("aria-pressed", "false");
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("REV/27,93"), expect.anything());
  });

  it("explains when the forecast can't load", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    render(<HourlyForecast />);

    expect(await screen.findByRole("status")).toHaveTextContent("Forecast unavailable: NWS returned 500");
  });
});
