// Things the sidekick says when poked, all drawn from the report.
import { formatHour } from "./format";

export function chatter({ clock, eras, focus, shift, album }) {
  return [
    clock?.onRepeat && `“${clock.onRepeat.name}” again? That's ${clock.onRepeat.count} times lately. No notes.`,
    focus?.leader.count > 1 && `${focus.leader.name} has ${focus.leader.count} spots on our chart. I've started a fan club.`,
    eras && `“${eras.oldest.name}” is from ${eras.oldest.album.year}. I wore it out.`,
    clock && `${formatHour(clock.peak)} is when we really get going.`,
    album && `I basically live inside ${album.name}.`,
    shift?.constant[0] && `${shift.constant[0].name} never left the chart. Neither will I.`,
    shift?.fresh[0] && `${shift.fresh[0].name} just moved in. I made a welcome sign.`,
    "Hey, that tickles.",
  ].filter(Boolean);
}
