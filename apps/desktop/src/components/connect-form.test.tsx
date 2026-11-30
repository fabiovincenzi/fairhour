import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { messages } from "../i18n/messages";
import { expectNoAxeViolations } from "../test/axe";
import { ConnectForm } from "./connect-form";

const copy = messages.en;

describe("ConnectForm", () => {
  it("shows the server and token fields with accessible labels", async () => {
    const { container } = render(<ConnectForm messages={copy} onConnect={vi.fn()} />);

    expect(screen.getByRole("heading", { name: copy.connectTitle })).toBeInTheDocument();
    expect(screen.getByLabelText(copy.serverLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(copy.tokenLabel)).toHaveAttribute("type", "password");
    await expectNoAxeViolations(container);
  });

  it("requires both fields", async () => {
    const onConnect = vi.fn();
    render(<ConnectForm messages={copy} onConnect={onConnect} />);

    await userEvent.click(screen.getByRole("button", { name: copy.connectAction }));

    expect(screen.getByText(copy.serverRequired)).toBeInTheDocument();
    expect(screen.getByText(copy.tokenRequired)).toBeInTheDocument();
    expect(onConnect).not.toHaveBeenCalled();
  });

  it("rejects a server URL that is not http or https", async () => {
    const onConnect = vi.fn();
    render(<ConnectForm messages={copy} onConnect={onConnect} />);

    await userEvent.type(screen.getByLabelText(copy.serverLabel), "ftp://fairhour.example");
    await userEvent.type(screen.getByLabelText(copy.tokenLabel), "secret");
    await userEvent.click(screen.getByRole("button", { name: copy.connectAction }));

    expect(screen.getByText(copy.serverInvalid)).toBeInTheDocument();
    expect(onConnect).not.toHaveBeenCalled();
  });

  it("normalizes the server URL and trims the token, clearing old errors", async () => {
    const onConnect = vi.fn();
    render(<ConnectForm messages={copy} onConnect={onConnect} />);
    const server = screen.getByLabelText(copy.serverLabel);
    const token = screen.getByLabelText(copy.tokenLabel);

    await userEvent.click(screen.getByRole("button", { name: copy.connectAction }));
    expect(screen.getByText(copy.serverRequired)).toBeInTheDocument();

    await userEvent.type(server, " https://fairhour.example/ ");
    await userEvent.type(token, " secret ");
    expect(screen.queryByText(copy.serverRequired)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: copy.connectAction }));

    expect(onConnect).toHaveBeenCalledWith({
      serverUrl: "https://fairhour.example",
      token: "secret",
    });
  });
});
