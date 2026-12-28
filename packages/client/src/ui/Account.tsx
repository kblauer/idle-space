import { NAME_MAX, NAME_RULES, type NameResult, parseName } from "@idle/shared";
import { type FormEvent, useState } from "react";
import { createPilot, signInAsGuest, signInWithGoogle, signOut } from "../net/account";
import { connect, rename } from "../net/connection";
import { useGame } from "../net/store";
import { Window } from "./Window";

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
      <section className="panel welcome" aria-label="Sign in">
        <h1>Idle Space</h1>
        <p className="muted">Sign in to board your ship. Your progress is saved to your account.</p>
        {account?.google && (
          <button type="button" className="primary" disabled={busy} onClick={() => void attempt(signInWithGoogle)}>
            Sign in with Google
          </button>
        )}
        {account?.guest && (
          <button type="button" disabled={busy} onClick={() => void attempt(signInAsGuest)}>
            Continue as test pilot
          </button>
        )}
        {failed && <p role="alert">Signing in did not work. Please try again.</p>}
      </section>
    </div>
  );
}

export function ChooseName() {
  return (
    <div className="overlay">
      <section className="panel welcome" aria-label="Choose a username">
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
        <button type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>
    </div>
  );
}

export function AccountWindow({ name }: { name: string }) {
  return (
    <Window title="Account">
      <NameForm action="Change username" current={name} submit={rename} />
      <button type="button" onClick={() => void signOut()}>
        Sign out
      </button>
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
      <label>
        Username
        <input
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setName(event.target.value);
            setResult(null);
          }}
        />
      </label>
      <p className="muted" role="status">
        {result ? MESSAGES[result] : NAME_RULES}
      </p>
      <button type="submit" className="primary" disabled={busy || name.trim() === current}>
        {action}
      </button>
    </form>
  );
}
