"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

// Preserve the privacy page's self-service account controls without fetching
// legacy teams, creating a player profile, or loading any competition data.
export default function AccountControls() {
  const [account, setAccount] = useState<{ id: string; email?: string } | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setAccount(session ? { id: session.user.id, email: session.user.email } : null);
      setConfirmation("");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || confirmation !== "DELETE" || !account) return;
    setPending(true);
    setMessage("");
    try {
      const client = getSupabaseBrowserClient();
      const session = (await client?.auth.getSession())?.data.session;
      if (!session || session.user.id !== account.id) {
        setMessage("Your session changed. Sign in again before continuing.");
        return;
      }
      const response = await fetch("/api/play/account", {
        method: "DELETE",
        headers: { Authorization: "Bearer " + session.access_token },
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.message || "Account deletion could not be confirmed.");
        return;
      }
      setMessage("Your account has been deleted.");
      setAccount(null);
      await client?.auth.signOut({ scope: "local" });
    } catch {
      setMessage("Unable to confirm account status. Please contact CGL support.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel mx-auto my-10 grid max-w-2xl gap-6 rounded-3xl p-7">
      <h1 className="text-4xl">Account settings</h1>
      <p>Use My clubhouse to sign in or manage your CGL membership.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/cgl/dashboard" className="btn-primary">My clubhouse</Link>
        <Link href="/privacy" className="btn-secondary">Privacy</Link>
        <Link href="/contact" className="btn-secondary">Contact support</Link>
      </div>
      {account && <details className="simple-details">
        <summary>Delete account</summary>
        <p className="my-4">This permanently removes the login for {account.email || "your account"}, player profile, team memberships and uploaded player photo. Shared event results may remain. Manage any active subscription separately before deleting your login.</p>
        <form className="grid gap-4" onSubmit={remove}>
          <label>Type DELETE to confirm
            <input className="field-control" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" disabled={pending} />
          </label>
          <button className="btn-danger" disabled={confirmation !== "DELETE" || pending}>
            {pending ? "Deleting..." : "Delete account"}
          </button>
        </form>
      </details>}
      <p role="status">{message}</p>
    </section>
  );
}
