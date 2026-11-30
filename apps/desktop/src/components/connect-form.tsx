import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  FormField,
  Input,
} from "@fairhour/ui";
import { useState } from "react";
import type { SyntheticEvent } from "react";

import type { Messages } from "../i18n/messages";
import { serverUrlSchema } from "../lib/auth/credentials";
import type { Credentials } from "../lib/auth/credentials";

interface ConnectFormProps {
  readonly messages: Messages;
  readonly onConnect: (credentials: Credentials) => void;
}

interface FormErrors {
  serverUrl?: string;
  token?: string;
}

/** Connects the desktop app to any Fairhour server with a personal access token. */
export function ConnectForm({ messages, onConnect }: ConnectFormProps) {
  const [serverUrl, setServerUrl] = useState("");
  const [token, setToken] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedUrl = serverUrlSchema.safeParse(serverUrl);
    const trimmedToken = token.trim();
    const nextErrors: FormErrors = {};
    if (!parsedUrl.success) {
      nextErrors.serverUrl =
        serverUrl.trim() === "" ? messages.serverRequired : messages.serverInvalid;
    }
    if (trimmedToken === "") nextErrors.token = messages.tokenRequired;
    setErrors(nextErrors);
    if (!parsedUrl.success || trimmedToken === "") return;
    onConnect({ serverUrl: parsedUrl.data, token: trimmedToken });
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold leading-tight">{messages.connectTitle}</h2>
        <CardDescription>{messages.connectDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <FormField
            label={messages.serverLabel}
            description={messages.serverDescription}
            required
            {...(errors.serverUrl === undefined ? {} : { error: errors.serverUrl })}
          >
            <Input
              name="serverUrl"
              type="url"
              autoComplete="url"
              placeholder={messages.serverPlaceholder}
              value={serverUrl}
              onChange={(event) => {
                setServerUrl(event.target.value);
                setErrors({});
              }}
            />
          </FormField>
          <FormField
            label={messages.tokenLabel}
            description={messages.tokenDescription}
            required
            {...(errors.token === undefined ? {} : { error: errors.token })}
          >
            <Input
              name="token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={messages.tokenPlaceholder}
              value={token}
              onChange={(event) => {
                setToken(event.target.value);
                setErrors({});
              }}
            />
          </FormField>
          <Button type="submit" className="self-start">
            {messages.connectAction}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
