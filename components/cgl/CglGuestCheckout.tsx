"use client";

import Link from "next/link";
import { CheckCircle2, Radio } from "lucide-react";
import { useEffect, useState } from "react";
import { CglHeading } from "./CglPublicExperience";
import { date, str, type CglSnapshot } from "./cgl-ui";
import s from "./Cgl2027.module.css";

const checkoutPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const accessPattern = /^[A-Za-z0-9_-]{43}$/;

// Keep private return URLs issued before account-only checkout working.
export default function CglGuestCheckout() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [returnStatus, setReturnStatus] = useState<CglSnapshot | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutId = params.get("checkout") ?? "";
    let accessKey = params.get("guest") ?? "";
    if (!checkoutPattern.test(checkoutId)) return;
    if (accessPattern.test(accessKey)) {
      try { sessionStorage.setItem(`cgl-guest-access:${checkoutId}`, accessKey); } catch { /* The private return URL remains usable. */ }
      params.delete("guest");
      const cleaned = `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleaned);
    } else {
      try { accessKey = sessionStorage.getItem(`cgl-guest-access:${checkoutId}`) ?? ""; } catch { /* Missing key handled below. */ }
    }
    if (!accessPattern.test(accessKey)) {
      setFailed(true);
      setMessage("This checkout return is missing its private confirmation key. Use your Square receipt or contact CGS for help.");
      return;
    }

    let cancelled = false;
    const check = async () => {
      setBusy(true);
      for (let attempt = 0; attempt < 6 && !cancelled; attempt += 1) {
        try {
          const response = await fetch("/api/cgl/guest-checkout/status", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checkoutId, accessKey }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "Payment confirmation is unavailable.");
          if (cancelled) return;
          setReturnStatus(result);
          setFailed(false);
          setMessage(str(result.message));
          if (result.confirmed === true) break;
        } catch (error) {
          if (cancelled) return;
          setFailed(true);
          setMessage(error instanceof Error ? error.message : "Payment confirmation is unavailable.");
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
      }
      if (!cancelled) setBusy(false);
    };
    void check();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className={s.page}>
      <CglHeading label="Square checkout" title="Your previous purchase">
        This receipt is for a guest payment. New purchases require a CGS account.
      </CglHeading>

      {returnStatus ? (
        <section className={`${s.panel} ${returnStatus.confirmed === true ? s.guestSuccess : ""}`} aria-live="polite">
          {returnStatus.confirmed === true ? <CheckCircle2 size={30} aria-hidden="true" /> : <Radio size={30} aria-hidden="true" />}
          <span className={s.badge}>{returnStatus.confirmed === true ? "PAYMENT CONFIRMED" : "CONFIRMING WITH SQUARE"}</span>
          <h2>{returnStatus.confirmed === true ? "Your CGL membership is ready." : "Your payment is still being checked."}</h2>
          <p>{str(returnStatus.message)}</p>
          <dl className={s.guestSummary}>
            <div><dt>Participant</dt><dd>{str(returnStatus.displayName)}</dd></div>
            <div><dt>SGT username</dt><dd>{str(returnStatus.sgtUsername)}</dd></div>
            <div><dt>Membership</dt><dd>{str(returnStatus.planCode).replaceAll("_", " ")}</dd></div>
            <div><dt>Paid through</dt><dd>{returnStatus.paidThrough ? date(returnStatus.paidThrough) : "Awaiting confirmation"}</dd></div>
          </dl>
          <p className={s.fine}>Keep your Square receipt. Use the same email address when creating your CGS account.</p>
        </section>
      ) : null}
      {message && !returnStatus && <p className={s.notice} role={failed ? "alert" : "status"}>{message}</p>}
      {busy && !returnStatus && <p role="status">Checking your payment with Square...</p>}
      <Link className={s.primary} href="/cgl/join">Go to memberships</Link>
    </div>
  );
}
