// quest.js — what one seed asks of the adventurer.
// Every seed sets exactly one quest: recover a relic, break a curse, or
// drive out a beast. A stone tablet somewhere in the low pass tells the
// truth about where the quest waits and where its gear sleeps; two
// travellers' rumours point elsewhere and are always wrong.

import { REGIONS } from './config.js';

export const QUEST_TYPES = {
  beast: {
    title: 'DRIVE OUT THE BEAST',
    name: 'Drive Out the Beast',
    thing: 'the Beast of the Pass',
    gearId: 'silver',
    gearWhy: 'Ordinary steel barely scratches the Beast. Silver cuts it.',
    intro: 'A beast dens in the high pass and no traveller gets through. Drive it out.',
    settle: 'Slay the Beast of the Pass',
    doneLine: 'The Beast falls. The pass breathes again — but the mountain answers.',
  },
  relic: {
    title: 'RECOVER THE RELIC',
    name: 'Recover the Relic',
    thing: 'the Sun Relic',
    gearId: 'rope',
    gearWhy: 'The Relic rests on a ledge no bare hands can climb. A rope gets you up.',
    intro: 'The Sun Relic was lost when the old shrine fell. Bring it down from the heights.',
    settle: 'Take the Sun Relic from its ledge',
    doneLine: 'The Relic is heavy and warm. Behind you, stone begins to move.',
  },
  curse: {
    title: 'BREAK THE CURSE',
    name: 'Break the Curse',
    thing: 'the Cursed Shrine',
    gearId: 'torch',
    gearWhy: 'The shrine\'s curse feeds on darkness. Only open flame breaks it.',
    intro: 'A curse on the old shrine turns every road cold. Burn it out.',
    settle: 'Burn the Cursed Shrine (stand beside it, press b, hold 2 turns)',
    doneLine: 'The shrine burns clean. The wind turns — and the pass turns with it.',
  },
};

// Seed order is fixed so a seed always means the same quest everywhere.
const TYPE_ORDER = ['relic', 'beast', 'curse'];

/**
 * Decide a run's quest from its seed: the type, the region where it waits,
 * the region holding its gear, the region holding the true clue tablet,
 * and the two false rumours.
 */
export function makeQuest(rng, seedNumber) {
  const type = TYPE_ORDER[Math.abs(seedNumber) % 3];
  const def = QUEST_TYPES[type];
  const targetRegion = rng.pick([4, 6, 7, 8]); // the high pass
  const gearRegion = rng.pick([1, 2, 5].filter((r) => r !== targetRegion));
  const tabletRegion = rng.pick([1, 2, 3]);
  const rumourRegions = rng
    .shuffle([3, 4, 5, 6, 7, 8].filter((r) => r !== targetRegion))
    .slice(0, 2);
  return {
    type,
    def,
    targetRegion,
    gearRegion,
    tabletRegion,
    rumours: [
      `A traveller swears ${def.thing} lies in ${REGIONS[rumourRegions[0]].name}.`,
      `A hunter insists it is in ${REGIONS[rumourRegions[1]].name}.`,
    ],
    clueText:
      `"${cap(def.thing)} waits in ${REGIONS[targetRegion].name}. ` +
      `What you need sleeps in ${REGIONS[gearRegion].name}. ` +
      `The rest is travellers' talk."`,
    clueRead: false,
    settled: false,
  };
}

/** The four objective steps, in order, with the state of each. */
export function objectiveSteps(quest, gear, phase) {
  const hasGear = gear.has(quest.def.gearId);
  return [
    { label: 'Read the clue tablet (A)', done: quest.clueRead },
    {
      label: quest.clueRead
        ? `Find the ${gearName(quest.def.gearId)} in ${REGIONS[quest.gearRegion].name}`
        : `Find the gear the quest needs`,
      done: hasGear,
    },
    {
      label: quest.clueRead
        ? `${quest.def.settle} — ${REGIONS[quest.targetRegion].name}`
        : quest.def.settle,
      done: quest.settled,
    },
    { label: 'Cross back to Base Camp and step home (>)', done: phase === 'won' },
  ];
}

function gearName(id) {
  return { silver: 'Silver Blade', rope: 'Climbing Rope', torch: 'Torch' }[id] ?? id;
}

function cap(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
