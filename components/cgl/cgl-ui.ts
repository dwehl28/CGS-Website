"use client";

import { useEffect, useState } from "react";

export type CglRow = Record<string, unknown>;
export type CglSnapshot = {
  status?: string;
  message?: string;
  [key: string]: unknown;
};
export function rows(value: unknown): CglRow[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is CglRow =>
          !!item && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}
export function row(value: unknown): CglRow {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as CglRow)
    : {};
}
export function str(value: unknown, fallback = "—"): string {
  return typeof value === "string" && value
    ? value
    : typeof value === "number"
      ? String(value)
      : fallback;
}
export function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
export function aud(cents: unknown): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: num(cents) % 100 ? 2 : 0,
  }).format(num(cents) / 100);
}

// Closed native selects cannot wrap. Keep the price and frequency visible.
export function membershipOption(plan: CglRow): string {
  const price = aud(plan.price_cents);
  if (plan.code === "casual_registration") return `Registration · ${price} once`;
  if (plan.code === "casual_season") return `Season Pass · ${price} once`;
  const interval = str(plan.billing_interval);
  const unit = interval === "annual" ? "year" : interval.replace(/ly$/, "");
  return `${str(plan.name).replace(/ membership$/i, "")} · ${price}/${unit}`;
}

export function membershipDirectory(data: CglSnapshot, now = Date.now()) {
  const plans = new Map(rows(data.plans).map(plan => [plan.code, plan.name]));
  const seasons = new Map(rows(data.seasons).map(season => [season.id, season.name]));
  const intents = new Map(rows(data.square_checkout_intents)
    .filter(intent => intent.environment === "production")
    .map(intent => [intent.membership_id, intent]));
  const memberships = new Map<unknown, CglRow[]>();
  // The top-level memberships list excludes sandbox payments, unlike billing history.
  for (const item of rows(data.memberships)) {
    if (row(item.metadata).environment === "sandbox") continue;
    const group = memberships.get(item.member_id) ?? [];
    group.push(item);
    memberships.set(item.member_id, group);
  }
  return rows(data.members).flatMap(member => {
    const contact = row(row(member.metadata).membership_contact);
    const records = memberships.get(member.id) ?? [{}];
    return records.map(record => {
      const intent = intents.get(record.id);
      const price = intent?.amount_cents ?? row(record.metadata).price_cents;
      return {
        id: str(record.id, str(member.id)), member_id: member.id,
        name: str(contact.name ?? member.display_name), email: str(member.email),
        membership: str(plans.get(record.plan_code) ?? record.plan_code, "No purchase").replaceAll("_", " "),
        status: (["active","cancel_scheduled"].includes(str(record.state)) && Date.parse(str(record.paid_through)) <= now
          ? "expired" : str(record.state, "Profile only")).replaceAll("_", " "),
        submitted_SGT: str(contact.sgt_username ?? (!member.sgt_verified_at ? member.sgt_username : null)),
        verified_SGT: member.sgt_verified_at ? str(member.sgt_username) : "Not linked",
        season: str(seasons.get(intent?.season_id)),
        plan_price: price != null ? aud(price) : "-",
        paid_through: record.paid_through ? date(record.paid_through) : "-",
        next_billing: record.next_billing_at ? date(record.next_billing_at) : "-",
        account: member.account_id ? "CGS" : "Legacy guest",
        handicap: str(member.handicap), handicap_status: str(member.handicap_status), eligibility: str(member.eligibility),
      };
    });
  });
}

// One row per player for day-to-day use. The directory retains each separate
// agreement for receipts, export and renewals, including historical attempts.
export function memberRoster(data: CglSnapshot, now = Date.now()) {
  const directory = membershipDirectory(data, now);
  const people = new Map<unknown, typeof directory>();
  for (const entry of directory) {
    const group = people.get(entry.member_id) ?? [];
    group.push(entry);
    people.set(entry.member_id, group);
  }
  const balances = new Map<unknown, { available: number; due: number; next: number }>();
  for (const lot of rows(data.credit_lots)) {
    const expiry = Date.parse(str(lot.expires_at));
    const amount = num(lot.remaining_amount);
    if (!(expiry > now && amount > 0)) continue;
    const wallet = balances.get(lot.member_id) ?? { available: 0, due: 0, next: Infinity };
    wallet.available += amount;
    if (expiry <= now + 30 * 86400000) wallet.due += amount;
    wallet.next = Math.min(wallet.next, expiry);
    balances.set(lot.member_id, wallet);
  }
  return Array.from(people.values(), records => {
    const contact = records[0];
    const wallet = balances.get(contact.member_id);
    const current = records.filter(item => ["active", "cancel scheduled"].includes(item.status));
    const pending = records.filter(item => ["pending", "past due"].includes(item.status));
    const visible = current.length ? current : pending;
    return {
      id: str(contact.member_id), name: contact.name, email: contact.email,
      sgt: contact.verified_SGT !== "Not linked" ? contact.verified_SGT : contact.submitted_SGT,
      membership: visible.length ? [...new Set(visible.map(item => item.membership))].join(" + ") : "No current plan",
      status: visible.length ? [...new Set(visible.map(item => item.status))].join(", ") :
        contact.status === "Profile only" ? "Profile only" : "Inactive",
      credits: wallet?.available ?? 0, expiring: wallet?.due ?? 0,
      next_expiry: wallet ? date(new Date(wallet.next).toISOString()) : "-",
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function date(value: unknown, withTime = false): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
    return "To be confirmed";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime
      ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" }
      : {}),
    timeZone: "Australia/Brisbane",
  }).format(new Date(value));
}
export function playerName(result: CglRow): string {
  return str(
    result.sgt_username ??
      result.username ??
      row(result.member).sgt_username ??
      result.player,
    "Player",
  );
}
export function availableWeek(week: CglRow): boolean {
  const now = Date.now();
  return (
    ["published", "open"].includes(str(week.status, "")) &&
    typeof week.opens_at === "string" &&
    Date.parse(week.opens_at) <= now &&
    typeof week.closes_at === "string" &&
    Date.parse(week.closes_at) > now
  );
}
export function useCglPublic(enabled = true, pricingOnly = false) {
  const [data, setData] = useState<CglSnapshot>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch(pricingOnly ? "/api/cgl/guest-checkout" : "/api/cgl/public", { signal: controller.signal })
        .then(async (response) => {
          const value = await response.json();
          setData(
            response.ok || value.status === "setup_required"
              ? value
              : {
                  status: "error",
                  message:
                    "League information could not be loaded. Please try again.",
                },
          );
        })
        .catch((error) => {
          if (error.name !== "AbortError")
            setData({
              status: "error",
              message:
                "League information could not be loaded. Please try again.",
            });
        });
    return () => controller.abort();
  }, [enabled, pricingOnly]);
  return data;
}
