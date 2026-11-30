import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { messages } from "./i18n/messages";
import { CREDENTIALS_STORAGE_KEY, readCredentials, writeCredentials } from "./lib/auth/credentials";
import { MemoryStorage } from "./test/memory-storage";
import { expectNoAxeViolations } from "./test/axe";
import { App } from "./app";

const copy = messages.en;
const now = "2026-05-01T09:00:00Z";

describe("App", () => {
  it("asks for a server and token when no credentials are saved", async () => {
    const { container } = render(<App locale="en" storage={new MemoryStorage()} />);

    expect(screen.getByRole("heading", { name: copy.connectTitle })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("saves credentials, shows the connected shell and disconnects", async () => {
    const storage = new MemoryStorage();
    const { container } = render(
      <App locale="en" storage={storage} now={now} timeZone="Europe/Rome" />,
    );

    await userEvent.type(screen.getByLabelText(copy.serverLabel), "https://fairhour.example/");
    await userEvent.type(screen.getByLabelText(copy.tokenLabel), "secret");
    await userEvent.click(screen.getByRole("button", { name: copy.connectAction }));

    expect(screen.getByRole("heading", { name: copy.connectedTitle })).toBeInTheDocument();
    expect(screen.getByText("https://fairhour.example")).toBeInTheDocument();
    expect(storage.getItem(CREDENTIALS_STORAGE_KEY)).toContain("secret");
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole("button", { name: copy.disconnectAction }));

    expect(screen.getByRole("heading", { name: copy.connectTitle })).toBeInTheDocument();
    expect(storage.getItem(CREDENTIALS_STORAGE_KEY)).toBeNull();
  });

  it("loads saved credentials from window storage on start", () => {
    writeCredentials(window.localStorage, {
      serverUrl: "https://fairhour.example",
      token: "secret",
    });

    render(<App locale="en" />);

    expect(screen.getByRole("heading", { name: copy.connectedTitle })).toBeInTheDocument();
    expect(readCredentials(window.localStorage)).not.toBeNull();
  });

  it("renders the Italian copy", () => {
    render(<App locale="it" storage={new MemoryStorage()} />);

    expect(screen.getByRole("heading", { name: messages.it.connectTitle })).toBeInTheDocument();
  });
});
