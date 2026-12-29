import { NAME_MAX, NAME_RULES, type NameResult, parseName } from "@idle/shared";
import { type FormEvent, useState } from "react";
import { createPilot, signInAsGuest, signInWithGoogle, signOut } from "../net/account";
import { connect, rename } from "../net/connection";
import { useGame } from "../net/store";
import { Button } from "./kit/Button";
import { Panel } from "./kit/display";
import { Field, TextInput } from "./kit/fields";
import { Window } from "./kit/Window";

/** Google sends the player back with this parameter when signing in fails or is cancelled. */
const SIGN_IN_FAILED = new URLSearchParams(location.search).has("error");

export function SignIn() {
  const account = useGame((state) => state.account);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(SIGN_IN_FAILED);
  const attempt = async (signIn: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await signIn();
      await connect();
    } catch (error) {
      console.warn("Could not sign in", error);
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <div className="overlay">
      <Panel className="welcome" label="Sign in">
        <h1>Idle Space</h1>
        <p className="muted">Sign in to board your ship. Your progress is saved to your account.</p>
        {account?.google && (
          <Button variant="primary" disabled={busy} onClick={() => void attempt(signInWithGoogle)}>
            Sign in with Google
          </Button>
        )}
        {account?.guest && (
          <Button disabled={busy} onClick={() => void attempt(signInAsGuest)}>
            Continue as test pilot
          </Button>
        )}
        {failed && <p role="alert">Signing in did not work. Please try again.</p>}
      </Panel>
    </div>
  );
}

export function ChooseName() {
  return (
    <div className="overlay">
      <Panel className="welcome" label="Choose a username">
        <h1>Welcome, pilot</h1>
        <p className="muted">Choose the name other pilots will see. Your first ship is waiting at Haven Station.</p>
        <NameForm
          action="Board your ship"
          submit={async (name) => {
            const result = await createPilot(name);
            if (result === "ok") void connect();
            return result;
          }}
        />
        <Button onClick={() => void signOut()}>
          Sign out
        </Button>
      </Panel>
    </div>
  );
}

export function AccountWindow({ name }: { name: string }) {
  return (
    <Window id="account" title="Account">
      <NameForm action="Change username" current={name} submit={rename} />
      <Button onClick={() => void signOut()}>
        Sign out
      </Button>
    </Window>
  );
}

const MESSAGES: Record<NameResult, string> = {
  ok: "Username saved.",
  invalid: `Use ${NAME_RULES}.`,
  taken: "Another pilot already has this name.",
  failed: "That did not work. Please try again.",
};

interface NameFormProps {
  action: string;
  current?: string;
  submit: (name: string) => Promise<NameResult>;
}

function NameForm({ action, current = "", submit }: NameFormProps) {
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NameResult | null>(null);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseName(name);
    if (!parsed) return setResult("invalid");
    setBusy(true);
    setResult(await submit(parsed));
    setBusy(false);
  };

  return (
    <form className="name-form" onSubmit={(event) => void send(event)}>
      <Field label="Username">
        <TextInput
          value={name}
          maxLength={NAME_MAX}
          onChange={(event) => {
            setName(event.target.value);
            setResult(null);
          }}
        />
      </Field>
      <p className="muted" role="status">
        {result ? MESSAGES[result] : NAME_RULES}
      </p>
      <Button type="submit" variant="primary" disabled={busy || name.trim() === current}>
        {action}
      </Button>
    </form>
  );
}
