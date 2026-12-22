"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatCents } from "@/lib/open-play/check-in-client";
import {
  checkoutRequestKey, deskRequest, DeskRequestError, isDeskTicketClosed,
  parsePendingDeskCheckout, recoverDeskSelection, type PendingDeskCheckout,
} from "@/lib/open-play/desk-recovery";
import {
  ticketTotals,
  personIdentity,
  type DeskState,
  type DeskItem,
  type DeskPerson,
} from "@/lib/open-play/desk";
import type {
  StaffSearchResult,
  StaffWaiverParticipant,
} from "@/lib/waivers/search";
import {
  EditWaiverNameDialog,
  type EditableWaiverName,
} from "@/components/open-play/EditWaiverNameDialog";
import { WaiverDeskManager } from "./WaiverDeskManager";
type Guest = StaffSearchResult | StaffWaiverParticipant;
const primary =
  "min-h-12 rounded-xl bg-emerald-700 px-5 py-3 font-black text-white disabled:opacity-50";
const secondary =
  "min-h-11 rounded-xl border-2 border-slate-300 bg-white px-4 py-2 font-bold text-slate-900 disabled:opacity-50";
const checkoutChoice = (selected: boolean) =>
  `min-h-12 rounded-xl border-2 px-4 py-3 font-black transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50 ${selected
    ? "border-emerald-700 bg-emerald-700 text-white"
    : "border-slate-300 bg-white text-slate-900"}`;
const idFor = (g: Guest) =>
  g.source === "legacy_smartwaiver" ? g.legacyParticipantId : g.participantId;
export function WaiverDeskClient({
  day,
  initial,
  isOwner = false,
  readOnly = false,
}: {
  day: string;
  initial: DeskState | null;
  isOwner?: boolean;
  readOnly?: boolean;
}) {
  const [state, setState] = useState<DeskState>(
    initial ?? { people: [], tickets: [] },
  );
  const [query, setQuery] = useState(""),
    [results, setResults] = useState<StaffSearchResult[]>([]),
    [group, setGroup] = useState<Guest[] | null>(null);
  const [loading, setLoading] = useState(false),
    [groupLoading, setGroupLoading] = useState(false),
    [recovering, setRecovering] = useState(true),
    [pendingCheckout, setPendingCheckout] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(
      initial ? "" : "Refresh to load the check-in desk.",
    );
  const [message, setMessage] = useState(""),
    [ticketId, setTicketId] = useState<string | null>(null),
    [stage, setStage] = useState<"search" | "checkout">("search");
  const [method, setMethod] = useState<"cash" | "card" | null>(null),
    [passes, setPasses] = useState<string[]>([]),
    [manage, setManage] = useState(false);
  const [category, setCategory] = useState<"open_play" | "birthday" | null>(null),
    [birthdayPartyId, setBirthdayPartyId] = useState<string | null>(null);
  const [nameTarget, setNameTarget] = useState<EditableWaiverName | null>(null);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const [savedCheckoutId, setSavedCheckoutId] = useState<string | null>(null);
  const feedback = useRef<HTMLDivElement>(null),
    groupPanel = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null),
    lock = useRef(false),
    createId = useRef<string | null>(null),
    attempt = useRef<PendingDeskCheckout | null>(null),
    selectedTicket = useRef<string | null>(null),
    readVersion = useRef(0),
    groupController = useRef<AbortController | null>(null);
  const storageKey = `jumpingjax:desk-ticket:${day}`;
  const ticket = state.tickets.find((t) => t.id === ticketId) ?? null;
  const base = ticket ? ticketTotals(ticket) : null;
  const personFor = (item: DeskItem) =>
    state.people.find((p) => p.id === item.attendance_id);
  const passValue = (item: DeskItem) =>
    Math.min(
      item.amount_cents ?? 0,
      item.classification === "child_2_or_under"
        ? 700
        : item.classification === "watching_adult"
          ? 0
          : 1000,
    );
  // A pass only counts while its guest is still in the group.
  const activePasses = passes.filter((id) => ticket?.items.some((item) => item.id === id));
  const deduction =
    ticket?.items.reduce(
      (sum, item) =>
        sum +
        (activePasses.includes(item.id)
          ? Math.min(
              passValue(item),
              Math.max(0, (item.amount_cents ?? 0) - item.credited_cents),
            )
          : 0),
      0,
    ) ?? 0;
  const partyDeduction = category === "birthday" && birthdayPartyId ? base?.due ?? 0 : 0;
  const due = Math.max(0, (base?.due ?? 0) - deduction - partyDeduction);
  useEffect(() => {
    if (error || message) feedback.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error, message]);
  useEffect(() => {
    if (group) groupPanel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [group]);
  const chooseTicket = useCallback((id: string | null) => {
    selectedTicket.current = id;
    setTicketId(id);
    setPasses([]);
    setMethod(null);
    setBirthdayPartyId(null);
    setCategory(null);
    attempt.current = null;
    setPendingCheckout(false);
    try {
      if (id) window.localStorage.setItem(storageKey, id);
      else window.localStorage.removeItem(storageKey);
      window.localStorage.removeItem(storageKey + ":checkout");
    } catch { /* Browser storage may be unavailable; keep the selection in memory. */ }
  }, [storageKey]);
  const resetCheckout = useCallback(() => {
    groupController.current?.abort();
    createId.current = null;
    chooseTicket(null);
    setQuery("");
    setResults([]);
    setGroup(null);
    setLoading(false);
    setGroupLoading(false);
    setStage("search");
    setSavedCheckoutId(null);
  }, [chooseTicket]);
  const refresh = useCallback(async () => {
    const version = ++readVersion.current;
    const body = await deskRequest<{ state: DeskState }>(`/api/admin/open-play/desk?date=${day}`);
    if (version === readVersion.current) {
      setState(body.state);
      setError(current => current === "Refresh to load the check-in desk." || current.startsWith("Live refresh failed.") ? "" : current);
      const recovered = recoverDeskSelection(body.state, selectedTicket.current, attempt.current);
      if (recovered.reason === "closed" || recovered.reason === "missing") {
        resetCheckout();
        if (recovered.reason === "closed") setError("");
        setMessage(recovered.reason === "closed"
          ? "The previous checkout is already saved. Ready for the next customer. View its receipt under Manage saved attendance and receipts."
          : "The previous ticket is unavailable. Ready for a new checkout; review saved attendance before adding guests.");
      }
      setRecovering(false);
    }
    return body.state;
  }, [day, resetCheckout]);
  useEffect(() => {
    let saved: string | null = null;
    let restored: PendingDeskCheckout | null = null;
    try {
      saved = window.localStorage.getItem(storageKey);
      restored = parsePendingDeskCheckout(window.localStorage.getItem(storageKey + ":checkout"));
    } catch { /* Continue when browser storage is unavailable. */ }
    selectedTicket.current = restored?.ticketId ?? saved;
    attempt.current = restored;
    void Promise.resolve().then(() => {
      setTicketId(selectedTicket.current);
      setPendingCheckout(!!restored);
      if (restored) {
        setMethod(restored.method);
        setPasses(restored.passes);
        setBirthdayPartyId(restored.birthdayPartyId ?? null);
        setCategory(restored.birthdayPartyId ? "birthday" : "open_play");
        setStage("checkout");
      }
    });
    void refresh().catch(e => setError(e.message));
    const refreshVisible = () => {
      if (!document.hidden && !lock.current)
        void refresh().catch(() =>
          setError(
            "Live refresh failed. Use Refresh before completing checkout.",
          ),
        );
    };
    document.addEventListener("visibilitychange", refreshVisible);
    const interval = window.setInterval(refreshVisible, 20000);
    return () => {
      document.removeEventListener("visibilitychange", refreshVisible);
      window.clearInterval(interval);
      groupController.current?.abort();
    };
  }, [refresh, storageKey]);
  useEffect(() => {
    const controller = new AbortController();
    if (!query.trim() || stage !== "search") return () => controller.abort();
    const timer = window.setTimeout(() => {
      void deskRequest<{ results: StaffSearchResult[] }>(
        `/api/admin/open-play/waivers/search?q=${encodeURIComponent(query.trim())}`,
        { signal: controller.signal },
      )
        .then((r) => {
          if (!controller.signal.aborted) {
            setResults(r.results);
            setLoading(false);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setError(e.message || "Search failed.");
            setLoading(false);
          }
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, stage]);
  async function command(action: string, payload: Record<string, unknown>) {
    const body = await deskRequest<{ result: { ticketId?: string; attendanceId?: string } }>("/api/admin/open-play/desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, date: day, action }),
    });
    return body.result;
  }
  async function mutate(action: string, payload: Record<string, unknown>) {
    if (lock.current || readOnly || recovering || attempt.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await command(action, payload);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function presenceFor(g: Guest) {
    const identity = g.dobYmd
      ? personIdentity(
          g.originalFirstName || g.firstName,
          g.originalLastName || g.lastName,
          g.dobYmd,
        )
      : null;
    return state.people.find(
      (p) =>
        (p.source === g.source &&
          (p.participant_id ?? p.legacy_participant_id) === idFor(g)) ||
        (identity && p.identity_key === identity),
    );
  }
  async function openGroup(result: StaffSearchResult) {
    setError("");
    groupController.current?.abort();
    setGroup(null);
    setGroupLoading(false);
    if (result.source === "legacy_smartwaiver") {
      setGroup(
        result.waiverParticipants?.length
          ? result.waiverParticipants
          : [result],
      );
      return;
    }
    const controller = new AbortController();
    groupController.current = controller;
    setGroupLoading(true);
    try {
      const body = await deskRequest<{ members: Guest[] }>(
        `/api/admin/open-play/waivers/groups/${encodeURIComponent(result.submissionId)}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setGroup(body.members);
        setGroupLoading(false);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Unable to open the group.");
        setGroupLoading(false);
      }
    }
  }
  async function add(g: Guest, from: "results" | "group" = "group") {
    if (lock.current || readOnly || recovering || attempt.current || !idFor(g)) return;
    setMessage("");
    setSavedCheckoutId(null);
    if (g.expired || !g.checkInEligible) {
      setGroup([g]);
      setError(
        "A current waiver with a date of birth is required before admission.",
      );
      return;
    }
    if ((ticket?.items.length ?? 0) >= 40) {
      setError("Complete this checkout before adding more than 40 guests.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setAddingKey(g.selectionKey);
    setError("");
    try {
      const before = await refresh();
      const identity = g.dobYmd ? personIdentity(g.originalFirstName || g.firstName, g.originalLastName || g.lastName, g.dobYmd) : null;
      const existingArrival = before.people.find(p =>
        (p.source === g.source && (p.participant_id ?? p.legacy_participant_id) === idFor(g)) ||
        (identity && p.identity_key === identity));
      const existingTicket = before.tickets.find(t => t.items.some(i => i.attendance_id === existingArrival?.id));
      if (existingTicket) {
        const current = before.tickets.find(t => t.id === selectedTicket.current);
        if (!isDeskTicketClosed(existingTicket) && (!current?.items.length || current.id === existingTicket.id)) {
          chooseTicket(existingTicket.id);
          setMessage(`✓ ${g.fullName} is checked in and in the current checkout. Their saved unpaid ticket is ready.`);
        } else {
          setMessage(isDeskTicketClosed(existingTicket)
            ? `✓ ${g.fullName} is already checked in and their checkout is complete. View their saved receipt below.`
            : `✓ ${g.fullName} is already checked in on another unpaid ticket. Open their saved checkout below; your current ticket stays saved.`);
          if (isDeskTicketClosed(existingTicket)) setManage(true);
          else setSavedCheckoutId(existingTicket.id);
        }
        return;
      }
      let target = selectedTicket.current;
      const active = before.tickets.find(t => t.id === target);
      if (active && ticketTotals(active).paid > 0) {
        setError("This ticket already has a payment. Finish its balance or use Next customer to start another checkout.");
        return;
      }
      if (!target) {
        createId.current ??= crypto.randomUUID();
        const made = await command("create_ticket", {
          ticketId: createId.current,
        });
        target = made.ticketId!;
        chooseTicket(target);
        createId.current = null;
      }
      const saved = await command("add", {
        ticketId: target,
        source: g.source,
        participantId: idFor(g),
      });
      let latest = await refresh();
      // Another desk may have added this guest while the request was in flight.
      // Never replace the current group with that guest's old receipt.
      if (saved.ticketId && saved.ticketId !== target) {
        setMessage(`${g.fullName} is already on another saved ticket. Your current checkout is kept. Review their receipt under Manage saved attendance and receipts.`);
        return;
      }
      const arrival = latest.people.find(
        (p) =>
          p.id === saved.attendanceId ||
          (p.source === g.source && (p.participant_id ?? p.legacy_participant_id) === idFor(g)) ||
          (identity && p.identity_key === identity),
      );
      const added = latest.tickets
        .find((t) => t.id === (saved.ticketId ?? target))
        ?.items.find((i) => i.attendance_id === arrival?.id);
      const mode = "adultMode" in g ? g.adultMode : null;
      if (!arrival || !added) {
        throw new Error("Check-in could not be confirmed in checkout. Use Refresh to check the saved ticket before retrying.");
      }
      if (added && g.role !== "child" && mode && !added.classification) {
        await command("edit", {
          ticketId: saved.ticketId ?? target,
          itemId: added.id,
          classification:
            mode === "playing" ? "playing_adult" : "watching_adult",
          amountCents: mode === "playing" ? 1000 : 0,
          reason: "",
        });
        latest = await refresh();
      }
      setMessage(
        `✓ ${g.fullName} added to this group. Search the next name, or press Group complete.`,
      );
      if (from === "results") {
        // Ready for the next child straight away.
        groupController.current?.abort();
        setQuery("");
        setResults([]);
        setGroup(null);
        setGroupLoading(false);
        window.setTimeout(() => input.current?.focus(), 50);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to add this guest. Refresh to check their saved arrival.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
      setAddingKey(null);
    }
  }
  async function complete() {
    if (lock.current || !ticket || !base?.ready || readOnly || recovering || isDeskTicketClosed(ticket)) return;
    if (!category) { setError("Choose Open play or Birthday party for this group."); return; }
    if (category === "birthday" && !birthdayPartyId) { setError("Choose the birthday party for this group."); return; }
    if (due > 0 && !method) {
      setError("Choose cash or card for the balance.");
      return;
    }
    const passes = activePasses;
    const key = checkoutRequestKey(ticket.id, method, passes, birthdayPartyId);
    if (attempt.current && attempt.current.key !== key) {
      setError(
        "Refresh and check the previous checkout before changing a retry.",
      );
      return;
    }
    attempt.current ??= { key, id: crypto.randomUUID(), ticketId: ticket.id, method, passes: [...passes], birthdayPartyId };
    setPendingCheckout(true);
    try { window.localStorage.setItem(storageKey + ":checkout", JSON.stringify(attempt.current)); }
    catch { /* The server also prevents recording checkout twice for a ticket. */ }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await command("complete_checkout", {
        ticketId: ticket.id,
        idempotencyKey: attempt.current.id,
        method,
        freePassItemIds: passes,
        birthdayPartyId,
      });
      resetCheckout();
      setMessage(birthdayPartyId ? "Birthday party check-in complete — free play. Ready for the next customer." : "Checkout complete. Ready for the next customer.");
      await refresh().catch(() =>
        setError("Checkout is saved. Refresh to reload the latest attendance."),
      );
      window.scrollTo({ top: 0 });
      window.setTimeout(() => input.current?.focus(), 50);
    } catch (e) {
      if (e instanceof DeskRequestError && [400, 401, 403, 429].includes(e.status)) {
        // These responses reject the command without committing checkout.
        attempt.current = null;
        setPendingCheckout(false);
        try { window.localStorage.removeItem(storageKey + ":checkout"); } catch { /* No storage. */ }
      }
      setError(
        e instanceof Error
          ? e.message
          : "Unable to complete checkout. Your saved ticket is still here.",
      );
      await refresh().catch(() => { /* Keep the original error and retry id on uncertain writes. */ });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function nextCustomer() {
    if (lock.current || readOnly) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await refresh();
      if (attempt.current) {
        setError("The last checkout is still unconfirmed. Retry Complete checkout with the same payment choice before starting the next customer.");
        return;
      }
      resetCheckout();
      setManage(false);
      setMessage("Ready for the next customer. Previous attendance and tickets remain saved.");
      window.scrollTo({ top: 0 });
      window.setTimeout(() => input.current?.focus(), 50);
    } catch (e) { setError(e instanceof Error ? e.message : "Refresh before starting the next customer."); }
    finally { lock.current = false; setBusy(false); }
  }
  const lines = ticket?.items ?? [];
  const step = stage === "search" ? 1 : !category || (category === "birthday" && !birthdayPartyId) ? 2 : 3;
  const selectedParty = (state.birthdayParties ?? []).find((party) => party.id === birthdayPartyId);
  const completed = (ticket as typeof ticket & { completed_at?: string })
    ?.completed_at;
  if (readOnly)
    return (
      <WaiverDeskManager
        day={day}
        initial={initial}
        isOwner={isOwner}
        readOnly
      />
    );
  return (
    <div className="mt-6 space-y-5 text-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-cyan-950 p-4 text-white">
        <p className="font-black">
          {state.people.filter((p) => !p.checked_out_at).length} guests here
          today
        </p>
        <div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={busy || recovering} onClick={() => void nextCustomer()}>Next customer</button><button
          type="button"
          className={secondary}
          disabled={busy}
          onClick={() => void refresh().then(() => setError("")).catch((e) => setError(e.message))}
        >
          Refresh
        </button></div>
      </div>
      {recovering && <p role="status">Checking saved attendance and checkout…</p>}
      {pendingCheckout && !recovering && <p role="status" className="rounded-xl bg-amber-50 p-4 font-bold text-amber-900">Checking the last checkout. Use Refresh to look for its receipt, or retry Complete checkout with the same choices.</p>}
      <div ref={feedback} className="scroll-mt-6">
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 font-semibold text-red-900"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-4 font-bold text-emerald-900"
        >
          {message}
        </p>
      )}
      {savedCheckoutId && !pendingCheckout && (
        <button type="button" className={`${primary} mt-3`} disabled={busy || recovering} onClick={() => {
          const saved = state.tickets.find(t => t.id === savedCheckoutId);
          if (!saved || isDeskTicketClosed(saved)) { setError("That checkout is no longer open. Refresh to review its saved receipt."); return; }
          chooseTicket(savedCheckoutId);
          setSavedCheckoutId(null);
          setStage("checkout");
          setMessage("Saved unpaid checkout opened. Your other ticket remains saved.");
        }}>Open saved checkout</button>
      )}
      </div>
      <ol aria-label="Check-in steps" className="grid grid-cols-3 gap-2 text-center text-sm font-black">
        {["1 · Build the group", "2 · Open play or birthday", "3 · Payment"].map((label, index) => (
          <li key={label} aria-current={step === index + 1 ? "step" : undefined}
            className={`rounded-xl border-2 px-2 py-2 ${step === index + 1 ? "border-emerald-700 bg-emerald-700 text-white" : step > index + 1 ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-500"}`}>
            {label}
          </li>
        ))}
      </ol>
      <div
        className={`grid items-start gap-5 ${lines.length ? "lg:grid-cols-[minmax(0,1fr)_380px]" : ""}`}
      >
        <div className="min-w-0 space-y-5">
          {stage === "search" ? (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <label htmlFor="desk-name-search" className="font-black">
                  Search a customer’s first, last, or full name
                </label>
                <input
                  ref={input}
                  id="desk-name-search"
                  type="search"
                  value={query}
                  autoComplete="off"
                  className="mt-3 min-h-12 w-full rounded-xl border-2 border-slate-300 px-4 text-base"
                  onChange={(e) => {
                    groupController.current?.abort();
                    setQuery(e.target.value);
                    setResults([]);
                    setGroup(null);
                    setGroupLoading(false);
                    setLoading(!!e.target.value.trim());
                    setError("");
                    setMessage("");
                    setSavedCheckoutId(null);
                  }}
                />
                <p className="mt-2 text-sm text-slate-600">
                  Click a name to add that person to the group, then search the next name. Use Show others on this waiver to add brothers, sisters or parents.
                </p>
              </section>
              {groupLoading && <p role="status">Opening waiver group…</p>}
              {group && (
                <section ref={groupPanel} className="scroll-mt-6 rounded-2xl border-2 border-cyan-200 bg-cyan-50 p-4">
                  <h2 className="text-xl font-black">Others on this waiver</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Click each person who is here to add them to the group. Keep
                    searching to add people from other waivers.
                  </p>
                  <div className="mt-4 space-y-3">
                    {group.map((g) => {
                      const presence = presenceFor(g),
                        savedTicket = state.tickets.find(t => t.items.some(i => i.attendance_id === presence?.id)),
                        onTicket =
                          presence &&
                          lines.some((i) => i.attendance_id === presence.id);
                      return (
                        <div
                          key={g.selectionKey}
                          className={`flex gap-3 rounded-xl border-2 p-3 ${onTicket ? "border-emerald-600 bg-emerald-100" : savedTicket ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white"}`}
                        >
                          <button
                            type="button"
                            className="min-h-14 flex-1 text-left"
                            disabled={
                              busy ||
                              recovering || pendingCheckout ||
                              (!!savedTicket && isDeskTicketClosed(savedTicket)) ||
                              !!onTicket ||
                              g.expired ||
                              !g.checkInEligible
                            }
                            onClick={() => void add(g)}
                          >
                            <span className="block text-lg font-black">
                              {g.fullName}
                            </span>
                            <span className="block text-sm text-slate-600">
                              {g.role === "child" ? "Child" : "Adult"} · {g.birthYear ? `Born ${g.birthYear}` : "Birthdate missing"}
                            </span>
                            <span className="mt-1 block text-sm font-bold text-emerald-800">
                              {onTicket
                                ? "✓ In this group"
                                : savedTicket ? "✓ Already checked in — open saved checkout"
                                : g.expired || !g.checkInEligible
                                  ? "New waiver required"
                                  : addingKey === g.selectionKey ? "Adding…" : "Click name to add to group"}
                            </span>
                            {(g.expired || !g.checkInEligible) && <span className="mt-1 block text-sm font-semibold text-red-800">{g.expiresOnYmd && g.expiresOnYmd <= day ? `Waiver expired ${g.expiresOnYmd}. Complete a new waiver.` : !g.dobYmd ? "Birthdate missing. Complete a new waiver with a date of birth." : "A current waiver is required before admission."}</span>}
                          </button>
                          <button
                            type="button"
                            className="text-sm font-bold underline"
                            onClick={() =>
                              setNameTarget(g as EditableWaiverName)
                            }
                          >
                            Edit name
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {group.some((g) => g.expired || !g.checkInEligible) && (
                    <Link
                      href="/waiver"
                      target="_blank"
                      className={`${primary} mt-4 inline-flex items-center`}
                    >
                      Open waiver form
                    </Link>
                  )}
                </section>
              )}
              <section>
                {query.trim() && <h2 className="mb-3 text-xl font-black">Search results</h2>}
                {loading ? (
                  <p role="status">Loading…</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {results.map((r) => {
                      const presence = presenceFor(r);
                      const savedTicket = state.tickets.find(t => t.items.some(i => i.attendance_id === presence?.id));
                      const onTicket = !!presence && lines.some(i => i.attendance_id === presence.id);
                      const closed = !!savedTicket && isDeskTicketClosed(savedTicket);
                      return (
                      <div key={r.selectionKey} className={`rounded-xl border-2 p-4 ${onTicket ? "border-emerald-600 bg-emerald-100" : savedTicket ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                      <button
                        type="button"
                        className="min-h-20 w-full text-left disabled:cursor-default"
                        aria-pressed={!!savedTicket}
                        disabled={busy || recovering || pendingCheckout || onTicket || closed}
                        onClick={() => void add(r, "results")}
                      >
                        <span className="block text-lg font-black">
                          {r.fullName}
                        </span>
                        <span className="mt-1 block text-sm text-slate-600">
                          {r.birthYear ? `Born ${r.birthYear}` : "Birthdate missing"}
                        </span>
                        <span className={`mt-2 block font-black ${savedTicket ? "text-emerald-900" : r.expired || !r.checkInEligible ? "text-red-800" : "text-slate-800"}`}>
                          {onTicket ? "✓ In this group" : closed ? "✓ Checked in — checkout complete" : savedTicket ? "✓ Checked in — click to reopen unpaid checkout" : addingKey === r.selectionKey ? "Adding…" : r.expired || !r.checkInEligible ? "New waiver required" : "Click name to add to group"}
                        </span>
                      </button>
                      <button type="button" className="mt-3 min-h-11 text-sm font-bold underline" disabled={busy || groupLoading} onClick={() => void openGroup(r)}>Show others on this waiver</button>
                      </div>
                    ); })}
                  </div>
                )}
                {query && !loading && !error && !results.length && (
                  <p>
                    No matching waiver. Check the spelling or sign a new waiver.
                  </p>
                )}
              </section>
            </>
          ) : (
            step === 2 ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h1 className="text-3xl font-black">Open play or birthday party?</h1>
              <p className="mt-2 text-slate-600">
                Choose where this whole group of {lines.length} is going.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy || pendingCheckout}
                  aria-pressed={category === "open_play"}
                  className={`${checkoutChoice(category === "open_play")} min-h-20 text-xl`}
                  onClick={() => { setError(""); setBirthdayPartyId(null); setCategory("open_play"); window.scrollTo({ top: 0 }); }}
                >
                  Open play
                </button>
                <button
                  type="button"
                  aria-expanded={category === "birthday"}
                  aria-controls="checkout-birthday-party"
                  aria-pressed={category === "birthday"}
                  disabled={busy || pendingCheckout || (base?.paid ?? 0) > 0}
                  className={`${checkoutChoice(category === "birthday")} min-h-20 text-xl`}
                  onClick={() => { setError(""); setPasses([]); setMethod(null); setBirthdayPartyId(null); setCategory("birthday"); }}
                >
                  Birthday party
                </button>
              </div>
              {category === "birthday" && (
                <fieldset id="checkout-birthday-party" className="mt-5 rounded-xl border-2 border-emerald-200 p-4">
                  <legend className="px-2 font-black">Which birthday party?</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(state.birthdayParties ?? []).map((party) => (
                      <button
                        type="button"
                        key={party.id}
                        disabled={busy || pendingCheckout}
                        className={`${checkoutChoice(false)} text-left`}
                        onClick={() => { setError(""); setBirthdayPartyId(party.id); window.scrollTo({ top: 0 }); }}
                      >
                        {party.label}
                      </button>
                    ))}
                  </div>
                  {!state.birthdayParties?.length && (
                    <p className="font-bold text-amber-800">
                      No birthday parties are booked for this date. Use Refresh to check again, or choose Open play.
                    </p>
                  )}
                </fieldset>
              )}
              <button
                type="button"
                disabled={busy || pendingCheckout}
                className={`${secondary} mt-6 w-full`}
                onClick={() => setStage("search")}
              >
                ← Back to add more names
              </button>
            </section>
            ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h1 className="text-3xl font-black">
                  {category === "birthday" ? "Birthday party" : "Open play payment"}
                </h1>
                <button
                  type="button"
                  disabled={busy || pendingCheckout}
                  className={secondary}
                  onClick={() => { setError(""); setPasses([]); setMethod(null); setBirthdayPartyId(null); setCategory(null); }}
                >
                  Change open play / birthday
                </button>
              </div>
              {category === "birthday" ? (
                <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 font-bold text-emerald-900">
                  {selectedParty?.label ?? "Selected birthday party"} — free play. Everyone in this group is checked into the party. No payment is due and no free passes are used.
                </p>
              ) : (
                <>
                  <h2 className="mt-5 text-lg font-black">1. Does anyone have a free pass?</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Tap Use free pass beside each person who hands you one. Skip this if nobody has a pass.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {lines.map((item) => {
                      const person = personFor(item);
                      const name = person ? displayName(person) : "Guest";
                      const eligible = (item.amount_cents ?? 0) > item.credited_cents && item.classification !== "watching_adult";
                      const used = activePasses.includes(item.id);
                      return (
                        <li key={item.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 p-3 ${used ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                          <span>
                            <span className="block font-black">{name}</span>
                            <span className="block text-sm text-slate-600">
                              {item.classification === "watching_adult" ? "Watching adult · Free"
                                : used ? `Free pass · −${formatCents(passValue(item))}`
                                : formatCents(Math.max(0, (item.amount_cents ?? 0) - item.credited_cents))}
                            </span>
                          </span>
                          {eligible && (
                            <button
                              type="button"
                              aria-pressed={used}
                              aria-label={`${used ? "Remove free pass from" : "Use free pass for"} ${name}`}
                              disabled={busy || pendingCheckout}
                              className={checkoutChoice(used)}
                              onClick={() => setPasses((p) => used ? p.filter((id) => id !== item.id) : [...p.filter((id) => id !== item.id), item.id])}
                            >
                              {used ? "✓ Free pass — tap to remove" : "Use free pass"}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <h2 className="mt-6 text-lg font-black">2. How is the rest being paid?</h2>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {(["cash", "card"] as const).map((m) => (
                      <button
                        type="button"
                        key={m}
                        disabled={busy || pendingCheckout || due === 0}
                        aria-pressed={due > 0 && method === m}
                        className={`${checkoutChoice(due > 0 && method === m)} min-h-16 text-xl`}
                        onClick={() => setMethod(m)}
                      >
                        {due > 0 && method === m && <span aria-hidden="true">✓ </span>}
                        {m === "card" ? "Card" : "Cash"}
                      </button>
                    ))}
                  </div>
                  <p role="status" className="mt-3 font-bold text-emerald-800">
                    {due > 0
                      ? `${method === "card" ? "Card" : method === "cash" ? "Cash" : "Choose cash or card"} for ${formatCents(due)}${activePasses.length > 0 ? ` + ${activePasses.length} free ${activePasses.length === 1 ? "pass" : "passes"}` : ""}`
                      : deduction > 0 ? "Free passes cover everything. No cash or card needed." : "No payment is due."}
                  </p>
                </>
              )}
              <dl className="mt-6 space-y-3 border-t border-slate-200 pt-4">
                <div className="flex justify-between">
                  <dt>Admission subtotal</dt>
                  <dd>{formatCents(base?.total ?? 0)}</dd>
                </div>
                {(base?.credit ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <dt>Previously covered admission</dt>
                    <dd>−{formatCents(base!.credit)}</dd>
                  </div>
                )}
                {deduction > 0 && (
                  <div className="flex justify-between text-emerald-800">
                    <dt>Free passes ({activePasses.length})</dt>
                    <dd>−{formatCents(deduction)}</dd>
                  </div>
                )}
                {category === "birthday" && <div className="flex justify-between text-emerald-800"><dt>Birthday party — free play</dt><dd>−{formatCents(partyDeduction)}</dd></div>}
                <div className="flex justify-between text-2xl font-black">
                  <dt>Amount due</dt>
                  <dd>{formatCents(due)}</dd>
                </div>
              </dl>
              <div className="mt-6 grid gap-3">
                <button
                  type="button"
                  className={`${primary} min-h-16 text-xl`}
                  disabled={
                    busy || recovering || !base?.ready || !!completed || (due > 0 && !method)
                  }
                  onClick={() => void complete()}
                >
                  {busy ? "Finishing…" : due > 0 && !method ? "Choose cash or card to finish" : "Finish check-in"}
                </button>
                <button
                  type="button"
                  disabled={busy || pendingCheckout}
                  className={secondary}
                  onClick={() => setStage("search")}
                >
                  ← Back to add more names
                </button>
              </div>
            </section>
            )
          )}
        </div>
        {ticket && lines.length > 0 && (
          <aside
            aria-label="This group"
            className="order-first self-start rounded-2xl border-2 border-emerald-300 bg-white p-4 shadow-lg lg:order-last lg:sticky lg:top-6"
          >
            <h2 className="text-xl font-black">
              This group ({lines.length})
            </h2>
            <div className="mt-4 space-y-3">
              {lines.map((item) => {
                const person = personFor(item);
                if (!person) return null;
                const adult = person.role !== "child";
                return (
                  <div key={item.id} className="rounded-xl bg-slate-50 p-3">
                    <div className="flex justify-between gap-2">
                      <p className="font-black">{displayName(person)}</p>
                      <button
                        type="button"
                        disabled={busy || recovering || pendingCheckout || !!completed || (base?.paid ?? 0) > 0}
                        aria-label={`Remove ${displayName(person)}`}
                        className="font-bold text-red-700"
                        onClick={() =>
                          void mutate("remove", {
                            ticketId: ticket.id,
                            itemId: item.id,
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.amount_cents === null
                        ? "Choose watching or playing"
                        : formatCents(item.amount_cents)}
                      {item.reason ? ` · ${item.reason}` : ""}
                    </p>
                    {adult && (
                      <fieldset className="mt-2">
                        <legend className="sr-only">
                          Attendance for {displayName(person)}
                        </legend>
                        <div className="flex flex-wrap gap-3">
                          {(["watching", "playing"] as const).map((mode) => (
                            <label
                              key={mode}
                              className="flex min-h-11 items-center gap-2 text-sm font-bold"
                            >
                              <input
                                type="checkbox"
                                className="h-5 w-5 accent-emerald-700"
                                checked={
                                  item.classification ===
                                  (mode === "playing"
                                    ? "playing_adult"
                                    : "watching_adult")
                                }
                                disabled={
                                  busy || recovering || pendingCheckout || !!completed || (base?.paid ?? 0) > 0
                                }
                                onChange={() =>
                                  void mutate("edit", {
                                    ticketId: ticket.id,
                                    itemId: item.id,
                                    classification:
                                      mode === "playing"
                                        ? "playing_adult"
                                        : "watching_adult",
                                    amountCents: mode === "playing" ? 1000 : 0,
                                    reason: "",
                                  })
                                }
                              />
                              {mode === "watching"
                                ? "Watching · Free"
                                : "Playing · $10"}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    )}
                    {activePasses.includes(item.id) && (
                      <p className="font-bold text-emerald-800">
                        Free pass assigned
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-4 flex justify-between text-xl font-black">
              <span>{stage === "checkout" ? "Amount due" : "Total"}</span>
              <span>{formatCents(due)}</span>
            </p>
            {stage === "search" && (
              <button
                type="button"
                className={`${primary} mt-4 w-full`}
                disabled={busy || recovering || !base?.ready || !!completed}
                onClick={() => {
                  setStage("checkout");
                  setError("");
                  window.scrollTo({ top: 0 });
                }}
              >
                Group complete — next
              </button>
            )}
            {!base?.ready && (
              <p className="mt-2 text-sm text-amber-800">
                Choose watching or playing for each adult.
              </p>
            )}
          </aside>
        )}
      </div>
      <button
        type="button"
        className={secondary}
        aria-expanded={manage}
        onClick={() => setManage((v) => !v)}
      >
        Manage saved attendance and receipts
      </button>
      {manage && (
        <WaiverDeskManager
          day={day}
          initial={state}
          isOwner={isOwner}
          readOnly={readOnly}
          onSaved={() => void refresh().catch(() => setError("Saved. Use Refresh to update the current desk view."))}
        />
      )}
      {nameTarget && (
        <EditWaiverNameDialog
          target={nameTarget}
          onClose={() => setNameTarget(null)}
          onSaved={() => {
            setNameTarget(null);
            setQuery("");
            setResults([]);
            setGroup(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
function displayName(person: DeskPerson) {
  return person.first_name + " " + person.last_name;
}
