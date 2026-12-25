"use client";

/**
 * Gate an irreversible action behind an explicit yes.
 *
 * These buttons used to reset a seeded demo, where the worst case was losing
 * placeholder data you could regenerate. There is no seed any more: against a
 * local store, this device holds the company's only copy — the people, the
 * premises, every shift anyone worked — and one mis-tap would take all of it
 * with no undo.
 *
 * `window.confirm` rather than a styled sheet on purpose. It is modal, it is
 * keyboard- and screen-reader-accessible without any work, and it cannot be
 * dismissed by a stray tap on the backdrop — which is exactly the behaviour a
 * destructive action wants, and exactly what a prettier custom dialog would
 * have to reimplement to be as safe.
 */
export function confirmDestructive(message: string, run: () => void): void {
  if (askDestructive(message)) run();
}

/**
 * The same question, answered rather than acted on.
 *
 * Some callers cannot be handed a callback: a sheet being thrown off the
 * screen has to know, before it starts animating, whether it is going —
 * because a sheet that slides away and springs back reads as a bug rather
 * than a question. `window.confirm` blocks, so the answer is available in
 * the same tick the gesture ends.
 */
export function askDestructive(message: string): boolean {
  if (typeof window === "undefined") return false;
  return window.confirm(message);
}

export const ERASE_DEVICE =
  "Erase everything on this device?\n\n" +
  "People, premises, attendance and routes all go, and there is no undo.";

export const DISCARD_PROJECT =
  "Discard this project?\n\n" +
  "Everything filled in so far goes, and the project is not created.";

export const DISCARD_CREW =
  "Discard this list?\n\n" +
  "Everybody still on it goes, and nobody joins the company.";

export const DISCARD_EDITS =
  "Leave without saving?\n\n" +
  "The changes made here go back to what they were.";

export const DISCARD_PERSON =
  "Discard this person?\n\n" +
  "What has been filled in goes, and nobody is added.";

export const DISCARD_INVITE =
  "Discard this invitation?\n\n" +
  "It has not been sent, and what was filled in goes with it.";

export const DISCARD_CLIENT =
  "Discard this client?\n\n" +
  "Nothing has been created yet — the company, the administrator, the plan " +
  "and the branding all go.";

export const DISCARD_UPDATE =
  "Discard this update?\n\n" +
  "The photos taken for it go with it, and they cannot be taken again.";

export const DISCARD_FENCE =
  "Leave the boundary unsaved?\n\n" +
  "The corners moved here go back to the saved shape.";

export const DISCARD_NOTE =
  "Discard this note?\n\n" +
  "What has been written goes, and nothing is posted to the project.";

export const DISCARD_TEAM =
  "Discard this team?\n\n" +
  "What has been filled in goes, and no team is created.";

export const DISCARD_TENDER =
  "Discard this tender?\n\n" +
  "What has been filled in goes, and no work is let to the mestry.";

export const DISCARD_DAY =
  "Discard this day sheet?\n\n" +
  "The heads and quantities filled in go, and the day is not recorded.";

export const DELETE_DAY =
  "Delete this day sheet?\n\n" +
  "Its labour and out-turn come off the tender, and there is no undo.";

export const DELETE_BILL =
  "Delete this draft bill?\n\n" +
  "Its days go back to unbilled, ready for another bill.";
