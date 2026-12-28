import type { Account, NameResult } from "@idle/shared";
import { createAuthClient } from "better-auth/client";
import { anonymousClient } from "better-auth/client/plugins";

const auth = createAuthClient({ baseURL: location.origin, plugins: [anonymousClient()] });

export async function loadAccount(): Promise<Account> {
  const response = await fetch("/api/account");
  if (!response.ok) throw new Error(`Could not load account: ${response.status}`);
  return (await response.json()) as Account;
}

/** Leaves the page. Returns only when that failed. */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await auth.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/" });
  if (error) throw new Error(error.message);
  // The browser is on its way to Google.
  await new Promise(() => {});
}

export async function signInAsGuest(): Promise<void> {
  const { error } = await auth.signIn.anonymous();
  if (error) throw new Error(error.message);
}

export async function signOut(): Promise<void> {
  const { error } = await auth.signOut();
  if (error) throw new Error(error.message);
  location.assign("/");
}

/** Makes sure that a session in use does not expire: this request renews its cookie. */
export async function renewSession(): Promise<void> {
  await auth.getSession().catch(() => {});
}

export async function createPilot(name: string): Promise<NameResult> {
  try {
    const response = await fetch("/api/pilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    return ((await response.json()) as { result: NameResult }).result;
  } catch {
    return "failed";
  }
}
