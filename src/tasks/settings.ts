// The general settings of Tasks, as todo4win has them (its config.Settings),
// kept in this browser. They are the user's way of working rather than data,
// so the server has no place for them.

import { useCallback, useEffect, useState } from "react";

export interface TaskSettings {
  confirmDelete: boolean;
  addOnTop: boolean;
  starredOnTop: boolean;
  completionSound: boolean;
  dueTodayInMyDay: boolean;
  reminders: boolean;
  showImportant: boolean;
  showPlanned: boolean;
  showAssigned: boolean;
  showAll: boolean;
  showCompleted: boolean;
  /** Hides smart lists without tasks. */
  autoHideEmpty: boolean;
}

/** todo4win's defaults, which are To Do's. */
export const DEFAULT_SETTINGS: TaskSettings = {
  confirmDelete: true,
  addOnTop: false,
  starredOnTop: true,
  completionSound: true,
  dueTodayInMyDay: true,
  reminders: true,
  showImportant: true,
  showPlanned: true,
  showAssigned: true,
  showAll: false,
  showCompleted: false,
  autoHideEmpty: false,
};

const KEY = "webmail:tasks:settings";

function read(): TaskSettings {
  try {
    const raw = window.localStorage.getItem(KEY);
    return { ...DEFAULT_SETTINGS, ...(raw ? (JSON.parse(raw) as Partial<TaskSettings>) : {}) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useTaskSettings(): [TaskSettings, (changes: Partial<TaskSettings>) => void] {
  const [settings, setSettings] = useState<TaskSettings>(read);

  // Another tab that changes them changes them here too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setSettings(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const change = useCallback((changes: Partial<TaskSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...changes };
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* kept for this page only */
      }
      return next;
    });
  }, []);

  return [settings, change];
}

// The sound of a completed task: todo4win's chime, a short rising C6 then
// G6, made here rather than shipped as a file.
let audio: AudioContext | null = null;

export function playChime() {
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    if (ctx.state === "suspended") void ctx.resume();
    const start = ctx.currentTime + 0.01;
    for (const [freq, at] of [
      [1046.5, 0],
      [1568.0, 0.07],
    ]) {
      for (const [mult, level] of [
        [1, 0.25],
        [2, 0.075],
      ]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq * mult;
        gain.gain.setValueAtTime(0, start + at);
        gain.gain.linearRampToValueAtTime(level, start + at + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.45);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start + at);
        osc.stop(start + at + 0.46);
      }
    }
  } catch {
    // No Web Audio: no sound.
  }
}
