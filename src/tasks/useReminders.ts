// Reminders are the client's (server ADR 25): while the web client is open,
// a task whose remindAt has passed is shown once, as a browser notification
// when the user allowed those, else in the page.
//
// The server does not say whether a reminder was shown, so this browser
// remembers it. A browser that has not seen a reminder before skips the ones
// that are more than a day old rather than showing a pile of them at once.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Task } from "./model";
import { dueReminders, reminderKey } from "./model";

const CHECK_MS = 15_000;
const STALE_MS = 24 * 3600_000;
const KEEP = 500;

function storageKey(customerId: number) {
  return `webmail:tasks:${customerId}:reminded`;
}

function readShown(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeShown(key: string, shown: Set<string>) {
  try {
    window.localStorage.setItem(key, JSON.stringify([...shown].slice(-KEEP)));
  } catch {
    /* shown again after a reload, which is harmless */
  }
}

/** Asks once for permission to notify, from something the user did. */
export function askNotificationPermission() {
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  void Notification.requestPermission().catch(() => {});
}

export function useReminders(
  customerId: number,
  tasks: Task[],
  ready: boolean,
  enabled: boolean,
  onOpen: (task: Task) => void,
): { inPage: Task | null; dismiss: () => void } {
  const key = storageKey(customerId);
  const shown = useRef<Set<string> | null>(null);
  const [inPage, setInPage] = useState<Task | null>(null);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const check = useCallback(() => {
    if (shown.current === null) return;
    const now = new Date();
    const due = dueReminders(tasksRef.current, now, shown.current);
    if (due.length === 0) return;
    for (const task of due) {
      shown.current.add(reminderKey(task));
      // With reminders off they pass unseen, rather than all coming at once
      // when they are turned on again.
      if (!enabledRef.current) continue;
      if (now.getTime() - new Date(task.remindAt!).getTime() > STALE_MS) continue;
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const n = new Notification(task.title, { body: "Reminder", tag: reminderKey(task) });
          n.onclick = () => {
            window.focus();
            openRef.current(task);
            n.close();
          };
          continue;
        } catch {
          // Some mobile browsers only notify from a service worker.
        }
      }
      setInPage(task);
    }
    writeShown(key, shown.current);
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    if (shown.current === null) shown.current = readShown(key);
    check();
    const timer = window.setInterval(check, CHECK_MS);
    return () => window.clearInterval(timer);
  }, [ready, key, check]);

  // A changed reminder is checked at once rather than at the next tick.
  useEffect(() => {
    if (ready) check();
  }, [tasks, ready, check]);

  return { inPage, dismiss: useCallback(() => setInPage(null), []) };
}
