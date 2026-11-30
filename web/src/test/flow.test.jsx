import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";
import { setJsonView } from "../components/JsonPane.jsx";
import { installFakeServer } from "./fakeServer.js";

let server;
beforeEach(() => { window.location.hash = "#/attack"; localStorage.clear(); setJsonView("form"); delete document.documentElement.dataset.present; delete document.documentElement.dataset.theme; server = installFakeServer(); });
afterEach(cleanup);
const verdict = () => screen.findByTestId("verdict");

describe("attack tab", () => {
  it("runs the bearer replay: the replay works, the lesson", async () => {
    render(<App />);
    expect(await verdict()).toHaveTextContent(/Replay worked \(200\).*lesson/);
    expect(within(screen.getByTestId("stolen")).getByText("Access token").nextSibling).toHaveTextContent("YES");
    expect(within(screen.getByTestId("stolen")).getByText("The private key").nextSibling).toHaveTextContent("no");
  });

  it("DPoP scenario: the replay is stopped by the key binding, and the stolen panel says token only", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S03");
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent(/Replay stopped \(401 invalid_token\).*DPoP key binding/));
    expect(within(screen.getByTestId("stolen")).getByText("A captured DPoP proof").nextSibling).toHaveTextContent("no");
    expect(screen.getAllByText(/STOPPED 401 invalid_token/).length).toBeGreaterThan(0);
  });

  it("full compromise (token and key) is shown as the honest limit", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S13");
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent(/honest limit/));
    expect(within(screen.getByTestId("stolen")).getByText("The private key").nextSibling).toHaveTextContent("YES");
  });

  it("Previous and Next move the highlighted step", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  });

  it("persona picker re-fills the cast tokens (banking)", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByTestId("vertical-select"), "banking");
    await waitFor(() => expect(screen.getAllByText(/Payments agent/).length).toBeGreaterThan(0));
    expect(document.body.textContent).not.toMatch(/\{\{/);
  });
});

describe("gateway tab", () => {
  it("turning a defence off re-runs and lets exactly that attack through; turn all on restores", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S03");
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent(/Replay stopped/));
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    await user.click(await screen.findByRole("checkbox", { name: /DPoP key binding/ }));
    await waitFor(() => expect(screen.getByTestId("gw-outcome")).toHaveTextContent(/allowed \(200\)/));
    expect(server.calls.filter((c) => c.path === "/api/run").at(-1).body.off).toEqual(["dpop_binding"]);
    await user.click(screen.getByRole("button", { name: "Turn all defences on" }));
    await waitFor(() => expect(screen.getByTestId("gw-outcome")).toHaveTextContent(/refused \(401/));
  });

  it("a different defence off does not let this attack through", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S03");
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    await user.click(await screen.findByRole("checkbox", { name: /Audience binding/ }));
    await waitFor(() => expect(server.calls.filter((c) => c.path === "/api/run").at(-1).body.off).toEqual(["audience"]));
    await waitFor(() => expect(screen.getByTestId("gw-outcome")).toHaveTextContent(/refused/));
  });

  it("mutation proof table holds for a scenario", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S05");
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    await user.click(await screen.findByRole("button", { name: "Run mutation proof" }));
    expect(await screen.findByTestId("mut-verdict")).toHaveTextContent(/Proof holds for S05/);
    const rows = within(screen.getByTestId("mut-table")).getAllByRole("row");
    expect(rows).toHaveLength(11);
    expect(within(screen.getByTestId("mut-table")).getByText("dpop_jti").nextSibling).toHaveTextContent(/GOT IN/);
  });
});

describe("token and raw tabs", () => {
  it("token tab shows cnf.jkt on a DPoP token and the proof of the step", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S03");
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent(/stopped/));
    await user.click(screen.getByRole("button", { name: /The thief/ }).closest("button") || screen.getAllByRole("button", { name: /STOPPED/ })[0]);
    await user.click(screen.getByRole("link", { name: "Token" }));
    expect(await screen.findByTestId("token-claims")).toHaveTextContent(/cnf/);
    expect(screen.getByTestId("proof-header")).toHaveTextContent(/dpop\+jwt/);
    expect(screen.getByTestId("proof-claims")).toHaveTextContent(/htu/);
  });

  it("token tab: every pane is a Form | JSON pane, the choice is shared, and the binding claims stand out", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByLabelText("Scenario"), "S03");
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent(/stopped/));
    await user.click(screen.getAllByRole("button", { name: /STOPPED/ })[0]);
    await user.click(screen.getByRole("link", { name: "Token" }));
    const claims = await screen.findByTestId("token-claims-box");
    expect(within(claims).getByRole("button", { name: "Form" })).toHaveAttribute("aria-pressed", "true");
    expect(within(claims).getByRole("button", { name: "JSON" })).toHaveAttribute("aria-pressed", "false");
    expect(claims.querySelector('[data-hot="true"]')).not.toBeNull();
    for (const id of ["token-claims", "proof-header", "proof-claims"]) expect(screen.getByTestId(`${id}-box`)).toHaveAttribute("data-view", "form");
    await user.click(within(claims).getByRole("button", { name: "JSON" }));
    for (const id of ["token-claims", "proof-header", "proof-claims"]) expect(screen.getByTestId(`${id}-box`)).toHaveAttribute("data-view", "raw");
    expect(screen.getByTestId("token-claims").tagName).toBe("PRE");
    expect(screen.getByTestId("token-claims")).toHaveTextContent(/"cnf": \{/);
    expect(screen.getByTestId("proof-header")).toHaveTextContent(/"typ": "dpop\+jwt"/);
  });

  it("raw tab shows the request, response and gateway log, as text", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByRole("link", { name: "Raw" }));
    expect(await screen.findByTestId("raw-request")).toHaveTextContent(/^GET /);
    expect(screen.getByTestId("raw-response-head")).toHaveTextContent(/^HTTP\/1.1 200/);
    expect(within(screen.getByTestId("gw-log")).getByText("authorized")).toBeInTheDocument();
  });

  it("raw tab: a response with a JSON body keeps its headers as text and gives the body a Form | JSON pane", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByRole("link", { name: "Raw" }));
    const box = await screen.findByTestId("raw-response-body-box");
    expect(box).toHaveAttribute("data-view", "form");
    expect(within(box).getByRole("button", { name: "Form" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("raw-response-body")).toHaveTextContent(/ok/);
    await user.click(within(box).getByRole("button", { name: "JSON" }));
    expect(screen.getByTestId("raw-response-body-box")).toHaveAttribute("data-view", "raw");
    expect(screen.getByTestId("raw-response-body")).toHaveTextContent(/"ok": true/);
    expect(screen.getByTestId("raw-response-head")).not.toHaveTextContent(/"ok"/);
  });
});

describe("Real-or-mock modal", () => {
  beforeEach(() => sessionStorage.clear());

  it("opens on a fresh session saying MOCK and what is simulated (mTLS included), with no simulation banner", async () => {
    render(<App />);
    const m = await screen.findByTestId("mode-modal");
    expect(m).toHaveAttribute("data-mode", "mock");
    expect(m).toHaveTextContent(/^MOCK/);
    expect(m).toHaveTextContent(/Everything is SIMULATED/);
    expect(m).toHaveTextContent(/no tenant and no outbound network/);
    expect(m).toHaveTextContent(/mTLS defence is a simulation/);
    expect(await verdict()).toBeInTheDocument();
    expect(screen.getByTestId("mode-modal")).toBe(m);   // the same element: loading to loaded did not remount it
    expect(screen.queryByTestId("banner")).toBeNull();
    expect(document.querySelector("main .banner")).toBeNull();
  });

  it("closes on Got it and stays closed after a same-session reload", async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(await screen.findByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    first.unmount();
    render(<App />);
    await verdict();
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });

  it("Escape closes it", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("mode-modal");
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
});

describe("shell", () => {
  it("Presenter keeps the Mock badge and the mode, hides coaching copy, shows the talk line, and is remembered", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByTestId("presenter"));
    expect(document.documentElement.dataset.present).toBe("1");
    expect(screen.getByTestId("mode-badge")).toBeVisible();
    expect(screen.getByTestId("mode-badge")).toHaveTextContent(/^Mock$/);   // modal only: no claim text, not even for screen readers
    expect(screen.getByTestId("mode-badge")).not.toHaveAttribute("title");   // modal only: the modal's claim is not repeated as a tooltip on the badge
    expect(screen.getByTestId("mode-select")).toBeVisible();
    expect(screen.getByTestId("presenter-say")).toHaveTextContent(/Whoever holds this token is the agent/);
    expect(localStorage.getItem("stl.present")).toBe("1");
    expect(screen.getByTestId("presenter")).toHaveTextContent("Exit present (Esc)");
  });

  it("P toggles presenter mode and Esc leaves it, both with the Mock badge on screen; modifier keys and typing are ignored", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.keyboard("p");
    expect(document.documentElement.dataset.present).toBe("1");
    expect(screen.getByTestId("mode-badge")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(document.documentElement.dataset.present).toBeUndefined();
    await user.keyboard("{Meta>}p{/Meta}");
    await user.keyboard("{Control>}P{/Control}");
    await user.keyboard("{Alt>}p{/Alt}");
    expect(document.documentElement.dataset.present).toBeUndefined();
    screen.getByLabelText("Scenario").focus();
    await user.keyboard("p");
    expect(document.documentElement.dataset.present).toBeUndefined();
    screen.getByLabelText("Scenario").blur();
    await user.keyboard("P");
    expect(document.documentElement.dataset.present).toBe("1");
    await user.keyboard("{Escape}");
    expect(localStorage.getItem("stl.present")).toBe("0");
  });

  it("the Mock | Real select is in the header of every tab; Real is disabled and the page stays in Mock", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    for (const t of ["Attack", "Gateway", "Token", "Diagram", "Raw"]) {
      await user.click(screen.getByRole("link", { name: t }));
      expect(screen.getByTestId("mode-select")).toHaveValue("mock");
      expect(screen.getByRole("option", { name: "Real" })).toBeDisabled();
    }
    expect(screen.getByTestId("mode-badge")).toHaveTextContent(/^Mock/);
  });

  it("a reset made through the API or the script is noticed when the page regains focus", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    await user.click(await screen.findByRole("checkbox", { name: /Audience binding/ }));
    expect(screen.getByRole("checkbox", { name: /Audience binding/ })).not.toBeChecked();
    server.bumpEpoch();
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(screen.getByTestId("reset-note")).toHaveTextContent(/Reset from outside the page/));
    expect(screen.getByRole("checkbox", { name: /Audience binding/ })).toBeChecked();
  });

  it("the main landmark is kept: one banner header, one main, and the section panel is inside it", async () => {
    render(<App />);
    await verdict();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main")).toContainElement(screen.getByTestId("panel"));
    expect(screen.getAllByRole("banner")).toHaveLength(1);
  });

  it("shell bar: brand, Mock badge, the current section pill and the TopMenu in header.shell-bar; no simulation banner opens <main>", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    const bar = document.querySelector("header.shell-bar");
    expect(bar).not.toBeNull();
    expect(bar.querySelector(".shell-brand h1")).toHaveTextContent("Stolen-token LAB");
    expect(bar.querySelector("[data-testid=mode-badge]")).toHaveTextContent(/^Mock/);
    expect(bar.querySelectorAll('.shell-nav a[aria-current="page"]')).toHaveLength(1);
    expect(bar.querySelector('.shell-nav a[aria-current="page"]')).toHaveTextContent("Attack");
    expect(bar.querySelector("[data-testid=top-menu]")).toHaveClass("shell-right");
    expect(bar.nextElementSibling).toBe(screen.getByRole("main"));
    expect(screen.queryByTestId("banner")).toBeNull();
    expect(document.querySelector("main .banner")).toBeNull();
    await user.click(screen.getByRole("link", { name: "Token" }));
    expect(bar.querySelector('.shell-nav a[aria-current="page"]')).toHaveTextContent("Token");
  });

  it("Run buttons use aria-disabled and keep focus while a run is in flight", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    const run = screen.getByRole("button", { name: "Run again" });
    run.focus();
    expect(run).not.toBeDisabled();
    await user.click(run);
    expect(run).toHaveFocus();
    expect(run).not.toBeDisabled();
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    const proof = await screen.findByRole("button", { name: "Run mutation proof" });
    proof.focus();
    await user.click(proof);
    expect(proof).not.toBeDisabled();
    await screen.findByTestId("mut-verdict");
    expect(screen.getByRole("button", { name: "Run mutation proof" })).toHaveFocus();
  });

  it("Reset turns every defence back on and tells the user", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    await user.click(await screen.findByRole("checkbox", { name: /Audience binding/ }));
    await user.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.getByTestId("reset-note")).toHaveTextContent(/all defences on/));
    expect(server.calls.some((c) => c.method === "POST" && c.path === "/api/reset")).toBe(true);
    expect(screen.getByRole("checkbox", { name: /Audience binding/ })).toBeChecked();
  });

  it("a defence can be switched off and back on, one at a time", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.click(screen.getByRole("link", { name: "Gateway" }));
    const box = await screen.findByRole("checkbox", { name: /Audience binding/ });
    await user.click(box); expect(box).not.toBeChecked();
    await user.click(box); expect(box).toBeChecked();
    expect(screen.getByRole("button", { name: "Turn all defences on" })).toHaveAttribute("aria-disabled", "true");
  });

  it("theme select sets data-theme; section pills are reachable by arrow keys", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    await user.selectOptions(screen.getByTestId("theme-select"), "light");
    expect(document.documentElement.dataset.theme).toBe("light");
    screen.getByRole("link", { name: "Attack" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(window.location.hash).toBe("#/gateway");
  });

  it("arrow keys move from the focused section pill, not the current one", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    screen.getByRole("link", { name: "Attack" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(window.location.hash).toBe("#/gateway");
    screen.getByRole("link", { name: "Raw" }).focus();
    await user.keyboard("{ArrowLeft}");
    expect(window.location.hash).toBe("#/diagram");
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Diagram" }));
  });

  it("server text is inert: markup and control characters render as text and chips", async () => {
    const { reveal } = await import("../lib/Inert.jsx");
    expect(reveal("<img src=x onerror=1>‮")).toEqual([{ text: "<img src=x onerror=1>" }, { chip: "[U+202E]" }]);
  });

  it("a server error shows the Mock modal and an alert, not a blank page", async () => {
    sessionStorage.clear();
    globalThis.fetch = async () => new Response("{}", { status: 500 });
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not reach/);
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
  });

  it("a scenario or persona that fails to run shows an alert", async () => {
    const user = userEvent.setup();
    render(<App />);
    await verdict();
    const ok = globalThis.fetch;
    globalThis.fetch = async (u, i) => (String(u).includes("/api/run") ? new Response(JSON.stringify({ message: "nope" }), { status: 400 }) : ok(u, i));
    await user.selectOptions(screen.getByLabelText("Scenario"), "S02");
    expect(await screen.findByRole("alert")).toHaveTextContent("nope");
  });
});
