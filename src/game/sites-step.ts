// The warren's site each tick: site goals met, true forms earned, adaptations
// gained, and the odd scare. Split from sites.ts, which holds the sites and
// their bonuses, so the bonuses don't depend on the economy that uses them.

import { GEMS } from './data';
import { depthDone } from './depths';
import { gemFits } from './economy';
import { working } from './rooms';
import { giftName, noteTrueForm } from './forms';
import { mult, STARTING_TREE } from './research';
import { adaptName, raidsLost, S, siteDef, TRUE_FORMS, type TrueFormDef } from './sites';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { aOrAn } from './words';

function goalMet(state: GameState): boolean {
  switch (state.legacy.site) {
    case 'fire-vent':
      return state.dragon.size >= S.ventGoalSize - 1e-9;
    case 'drowned-bog':
      return state.colonies.sites.filter((x) => x.colony).length >= S.bogGoalColonies && state.dragon.size >= TUNING.adultSize - 1e-9;
    case 'volcano':
      return state.dragon.size >= S.volcanoGoalSize - 1e-9;
    case 'sky-peak':
      return (state.dragon.wins['walled-city'] ?? 0) > 0;
    case 'depths':
      return depthDone(state);
    case 'dwarf-ruin':
      return STARTING_TREE.every((p) => state.research.done.includes(p.id));
  }
  return false;
}

/** The true form this dragon would take at Ancient here, if any (jewelled first, then its metal). */
export function trueFormFor(state: GameState): TrueFormDef | undefined {
  const d = state.dragon;
  if (!d.form || state.legacy.era < TUNING.trueFormsFromEra) return undefined;
  const here = TRUE_FORMS.filter((f) => f.site === state.legacy.site);
  return (
    (d.jewelled ? here.find((f) => f.from === 'jewelled') : undefined) ??
    here.find((f) => f.from === d.form) ??
    // the Cloud dragon: any form, if no raid went badly this run
    (raidsLost(state) === 0 ? here.find((f) => f.from === 'any') : undefined)
  );
}

// ---------- each step ----------

/** The site's goal, true forms at Ancient, and the haunting. */
export function sitesStep(state: GameState, h: number, rand: () => number): string[] {
  const out: string[] = [];
  const leg = state.legacy;
  const site = siteDef(leg.site);
  if (site.adaptation && !leg.earned.includes(site.adaptation) && goalMet(state)) {
    leg.earned.push(site.adaptation);
    out.push(
      `${site.name} has been tamed. The kobolds born here will carry a little of it: ${adaptName(site.adaptation)}, if the line keeps it.`,
    );
  }
  const d = state.dragon;
  if (d.form && !d.trueForm && d.size >= TUNING.ancientSize - 1e-9) {
    const tf = trueFormFor(state);
    if (tf) {
      d.trueForm = tf.id;
      for (const x of [tf.gift, tf.adaptation]) if (!leg.earned.includes(x)) leg.earned.push(x);
      const first = !leg.bestiary.includes(tf.id);
      if (first) leg.bestiary.push(tf.id);
      noteTrueForm(state, tf.name, tf.text, tf.gift, tf.adaptation, first);
      out.push(
        `The dragon has grown Ancient, and ${site.name.toLowerCase()} has changed it. It is ${aOrAn(tf.name.toLowerCase())} now. ${tf.text}${first ? ' A new entry for the bestiary. The kobolds will remember what it taught them in every warren after this one.' : ''} The line could keep ${giftName(tf.gift)} and ${adaptName(tf.adaptation)}.`,
      );
    }
  }
  if (leg.site === 'dwarf-ruin' && rand() < (h / S.spookHours) * mult(state, 'haunt')) {
    const line = spook(state);
    if (line) out.push(line);
  }
  if (leg.site === 'volcano') {
    if (rand() < h / S.quakeHours) {
      const [lo, hi] = S.quakeKills;
      let n = 0;
      for (let k = lo + Math.floor(rand() * (hi - lo + 1)); k > 0; k--) if (spook(state)) n++;
      state.losses.died += n;
      out.push(
        n
          ? `The volcano shook. The kobolds held on to the walls, and ${n === 1 ? 'one of them was' : `${n} of them were`} buried before anyone could dig them out.`
          : 'The volcano shook. Everyone held on to the walls, and the walls held on to everyone.',
      );
    }
    // the obsidian quarry turns up quartz now and then
    const q = state.rooms['obsidian-quarry'];
    if (q && !q.refit && rand() < working(state, 'obsidian-quarry') * S.obsidianQuartz * h && gemFits(state)) {
      state.gems.quartz = (state.gems.quartz ?? 0) + 1;
      state.totalEarned += GEMS[0].value;
    }
  }
  return out;
}

/** A crowd kobold runs off, from idle or the biggest crew. */
function spook(state: GameState): string | null {
  if (state.idle >= 1) state.idle -= 1;
  else {
    let best = '';
    for (const [room, n] of Object.entries(state.crews)) if (n >= 1 && (!best || n > state.crews[best])) best = room;
    if (!best) return null;
    state.crews[best] -= 1;
  }
  return "Something in the old ruin breathed on a kobold's neck. They ran for the surface and have not come back.";
}
