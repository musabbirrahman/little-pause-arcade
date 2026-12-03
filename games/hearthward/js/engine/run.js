// Run lifecycle manager: run state, deck/charm management, rewards, shops, campfires, events, scoring

import { SeededRNG } from '../rng.js';
import { getWarden } from '../data/wardens.js';
import { CARD_DEFS, REWARDABLE_CARD_IDS, createCardInstance } from '../data/cards.js';
import { CHARM_DEFS, SHOP_CHARM_IDS, BOSS_CHARM_IDS } from '../data/charms.js';
import { EVENT_DEFS, getDailyMutator } from '../data/events.js';
import { generateActMap, findNodeById } from './mapgen.js';
import { createBattleState } from './combat.js';

export function getBlightModifiers(blightLevel = 0) {
  return {
    level: blightLevel,
    startingFlame: blightLevel >= 1 ? 7 : 8,
    enemyHpBonus: blightLevel >= 3 ? 1 : 0,
    enemyDmgBonus: blightLevel >= 2 ? 1 : 0,
    shopPriceMult: blightLevel >= 4 ? 1.2 : 1.0,
  };
}

export const RUN_BLESSINGS = [
  { id: 'gale_winds', name: 'Gale Winds', icon: '🌬️', desc: 'All Pushes push enemies +1 tile farther.' },
  { id: 'flow_overdrive', name: 'Flow Overdrive', icon: '✨', desc: 'Start every battle at Flow 1 (×1.25 damage).' },
  { id: 'rich_trail', name: 'Rich Trail', icon: '🪙', desc: 'Begin your expedition with +40 extra Sun-Shards.' },
  { id: 'hearth_blessing', name: 'Hearth Blessing', icon: '🎁', desc: 'Begin with 1 bonus random Common/Uncommon Charm.' },
];

export function createNewRun({
  wardenId = 'rowan',
  seed,
  isDaily = false,
  blightLevel = 0,
  mode = 'standard',
  blessings = [],
}) {
  const rng = new SeededRNG(seed);
  const wardenDef = getWarden(wardenId);
  const blight = getBlightModifiers(blightLevel);
  const mutator = isDaily ? getDailyMutator(rng) : null;
  const activeBlessings = isDaily ? [] : Array.from(new Set(blessings));
  const isCozy = mode === 'cozy' && !isDaily;

  const deck = wardenDef.starterDeck.map((cid, idx) =>
    createCardInstance(cid, false, `c_${idx + 1}`)
  );

  const charms = wardenDef.starterCharm ? [wardenDef.starterCharm] : [];
  if (activeBlessings.includes('hearth_blessing')) {
    const pool = SHOP_CHARM_IDS.filter((id) => !charms.includes(id));
    const bonusCharm = rng.pick(pool);
    if (bonusCharm) charms.push(bonusCharm);
  }

  const maxHp = wardenDef.maxHp + (isCozy ? 4 : 0);
  const maxFlame = 8 + (isCozy ? 2 : 0);
  const startingFlame = Math.min(maxFlame, blight.startingFlame + (isCozy ? 2 : 0));

  const run = {
    version: 1,
    seed,
    isDaily,
    mode: isCozy ? 'cozy' : 'standard',
    blessings: activeBlessings,
    mutatorId: mutator?.id ?? null,
    mutator,
    blightLevel,
    wardenId: wardenDef.id,
    act: 1,
    hp: maxHp,
    maxHp,
    valleyFlame: startingFlame,
    maxValleyFlame: maxFlame,
    shards: (isDaily ? 45 : 30) + (activeBlessings.includes('rich_trail') ? 40 : 0),
    deck,
    nextCardSeq: deck.length + 1,
    charms,
    map: generateActMap(1, rng, blightLevel),
    screen: 'map', // 'map' | 'battle' | 'reward' | 'shop' | 'campfire' | 'event' | 'summary'
    activeBattle: null,
    pendingReward: null,
    pendingShop: null,
    pendingEvent: null,
    seenEventIds: [],
    stats: {
      battlesWon: 0,
      elitesWon: 0,
      bossesWon: 0,
      collisions: 0,
      drowned: 0,
      enemiesDefeated: 0,
      maxFlowTier: 0,
      perfectHearths: 0,
      act1Cleared: false,
      act2Cleared: false,
      victory: false,
    },
    rngState: rng.getState(),
  };

  return run;
}

export function enterNode(run, nodeId) {
  const node = findNodeById(run.map, nodeId);
  if (!node) return { ok: false, error: 'Node not found' };

  const rng = SeededRNG.fromState(run.rngState);
  run.map.currentNodeId = nodeId;

  if (node.type === 'skirmish' || node.type === 'elite' || node.type === 'boss') {
    run.activeBattle = createBattleState(run, node.type, rng);
    run.screen = 'battle';
  } else if (node.type === 'campfire') {
    run.screen = 'campfire';
  } else if (node.type === 'shop') {
    run.pendingShop = generateShopInventory(run, rng);
    run.screen = 'shop';
  } else if (node.type === 'event') {
    const unseen = EVENT_DEFS.filter((e) => !run.seenEventIds.includes(e.id));
    const ev = rng.pick(unseen.length > 0 ? unseen : EVENT_DEFS);
    run.seenEventIds.push(ev.id);
    run.pendingEvent = ev;
    run.screen = 'event';
  }

  run.rngState = rng.getState();
  return { ok: true, node };
}

function generateShopInventory(run, rng) {
  const blight = getBlightModifiers(run.blightLevel);
  const mult = blight.shopPriceMult;

  const cardPool = rng.sample(REWARDABLE_CARD_IDS, 4).map((cid) => {
    const def = CARD_DEFS[cid];
    const basePrice = def.rarity === 'rare' ? 75 : def.rarity === 'uncommon' ? 50 : 35;
    return {
      kind: 'card',
      card: createCardInstance(cid, false, `c_${run.nextCardSeq++}`),
      price: Math.round(basePrice * mult),
      sold: false,
    };
  });

  const availCharms = SHOP_CHARM_IDS.filter((cid) => !run.charms.includes(cid));
  const charmPool = rng.sample(availCharms, 2).map((cid) => {
    const def = CHARM_DEFS[cid];
    const basePrice = def.rarity === 'uncommon' ? 95 : 70;
    return {
      kind: 'charm',
      charmId: cid,
      price: Math.round(basePrice * mult),
      sold: false,
    };
  });

  return {
    cards: cardPool,
    charms: charmPool,
    removeCost: Math.round(45 * mult),
    removedUsed: false,
    healCost: Math.round(25 * mult),
    healedUsed: false,
  };
}

export function completeBattle(run, battleState) {
  const rng = SeededRNG.fromState(battleState.rngState);
  run.hp = Math.max(1, battleState.warden.hp);

  // Apply Valley Flame repair if Hearth Mending was cast
  if (battleState.healValleyFlame) {
    run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + battleState.healValleyFlame);
  }

  // Valley Flame drops by 1 for each Hearth lost in battle
  const destroyedHearths = battleState.hearths.filter((h) => h.hp <= 0).length;
  if (destroyedHearths > 0) {
    run.valleyFlame = Math.max(0, run.valleyFlame - destroyedHearths);
  }

  // Dewdrop Vial heals +3 HP after win
  if (run.charms.includes('dewdrop_vial')) {
    run.hp = Math.min(run.maxHp, run.hp + 3);
  }

  // Update run stats
  run.stats.battlesWon += 1;
  if (battleState.encounterType === 'elite') run.stats.elitesWon += 1;
  if (battleState.encounterType === 'boss') {
    run.stats.bossesWon += 1;
    if (run.act === 1) run.stats.act1Cleared = true;
    if (run.act === 2) run.stats.act2Cleared = true;
  }
  run.stats.collisions += battleState.stats.collisions;
  run.stats.drowned += battleState.stats.drowned;
  run.stats.enemiesDefeated += battleState.stats.enemiesDefeated;
  run.stats.maxFlowTier = Math.max(run.stats.maxFlowTier, battleState.stats.maxFlowTier);
  if (battleState.stats.hearthDamageTaken === 0) {
    run.stats.perfectHearths += 1;
  }

  if (run.map.currentNodeId) {
    const node = findNodeById(run.map, run.map.currentNodeId);
    if (node) node.completed = true;
    run.map.clearedNodeIds.push(run.map.currentNodeId);
  }

  run.activeBattle = null;

  // Check if Act 3 Boss defeated -> Victory!
  if (battleState.encounterType === 'boss' && run.act === 3) {
    run.stats.victory = true;
    run.screen = 'summary';
    run.rngState = rng.getState();
    return { type: 'victory' };
  }

  // Build Reward Bundle
  const baseShards = battleState.encounterType === 'boss' ? 50 : battleState.encounterType === 'elite' ? 32 : 20;
  const shardMult = run.charms.includes('gilded_acorn') ? 1.35 : 1.0;
  const shardsEarned = Math.round((baseShards + rng.int(0, 6)) * shardMult);
  run.shards += shardsEarned;

  // 3 Card choices weighted by encounter
  const rareChance = battleState.encounterType === 'boss' ? 0.5 : battleState.encounterType === 'elite' ? 0.3 : 0.12;
  const cardChoices = [];
  const pickedIds = new Set();
  for (let i = 0; i < 3; i++) {
    const wantRare = rng.chance(rareChance);
    const pool = REWARDABLE_CARD_IDS.filter((id) => {
      if (pickedIds.has(id)) return false;
      return wantRare ? CARD_DEFS[id].rarity === 'rare' : CARD_DEFS[id].rarity !== 'rare';
    });
    const cid = rng.pick(pool.length > 0 ? pool : REWARDABLE_CARD_IDS);
    pickedIds.add(cid);
    const isUp = run.act >= 2 && rng.chance(0.25);
    cardChoices.push(createCardInstance(cid, isUp, `c_${run.nextCardSeq++}`));
  }

  // Charm drop for Elites & Bosses
  let charmReward = null;
  if (battleState.encounterType === 'boss') {
    const bossPool = BOSS_CHARM_IDS.filter((id) => !run.charms.includes(id));
    charmReward = rng.pick(bossPool.length > 0 ? bossPool : SHOP_CHARM_IDS.filter((id) => !run.charms.includes(id)));
  } else if (battleState.encounterType === 'elite') {
    const pool = SHOP_CHARM_IDS.filter((id) => !run.charms.includes(id));
    charmReward = rng.pick(pool);
  }
  if (charmReward) {
    grantCharm(run, charmReward);
  }

  run.pendingReward = {
    shardsEarned,
    cardChoices,
    charmReward,
    isBossReward: battleState.encounterType === 'boss',
    cardPicked: false,
  };
  run.screen = 'reward';
  run.rngState = rng.getState();
  return { type: 'reward', reward: run.pendingReward };
}

export function grantCharm(run, charmId) {
  if (!charmId || run.charms.includes(charmId)) return false;
  run.charms.push(charmId);
  if (charmId === 'hearthstone_core') {
    run.maxValleyFlame += 2;
    run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + 2);
  }
  return true;
}

export function claimCardReward(run, cardIndex) {
  if (!run.pendingReward || run.pendingReward.cardPicked) return false;
  if (cardIndex !== null && cardIndex >= 0 && run.pendingReward.cardChoices[cardIndex]) {
    run.deck.push(run.pendingReward.cardChoices[cardIndex]);
  }
  run.pendingReward.cardPicked = true;
  return true;
}

export function finishRewardAndAdvance(run) {
  const isBoss = run.pendingReward?.isBossReward;
  run.pendingReward = null;

  if (isBoss && run.act < 3) {
    const rng = SeededRNG.fromState(run.rngState);
    run.act += 1;
    run.hp = Math.min(run.maxHp, run.hp + Math.ceil(run.maxHp * 0.4));
    run.map = generateActMap(run.act, rng, run.blightLevel);
    run.rngState = rng.getState();
  }
  run.screen = 'map';
}

export function buyShopCard(run, idx) {
  const item = run.pendingShop?.cards[idx];
  if (!item || item.sold || run.shards < item.price) return false;
  run.shards -= item.price;
  item.sold = true;
  run.deck.push(item.card);
  return true;
}

export function buyShopCharm(run, idx) {
  const item = run.pendingShop?.charms[idx];
  if (!item || item.sold || run.shards < item.price) return false;
  run.shards -= item.price;
  item.sold = true;
  grantCharm(run, item.charmId);
  return true;
}

export function buyShopRemoveCard(run, deckUid) {
  if (!run.pendingShop || run.pendingShop.removedUsed || run.shards < run.pendingShop.removeCost || run.deck.length <= 5) {
    return false;
  }
  const idx = run.deck.findIndex((c) => c.uid === deckUid);
  if (idx === -1) return false;
  run.shards -= run.pendingShop.removeCost;
  run.deck.splice(idx, 1);
  run.pendingShop.removedUsed = true;
  return true;
}

export function buyShopHeal(run) {
  if (!run.pendingShop || run.pendingShop.healedUsed || run.shards < run.pendingShop.healCost) return false;
  run.shards -= run.pendingShop.healCost;
  run.hp = Math.min(run.maxHp, run.hp + 8);
  run.pendingShop.healedUsed = true;
  return true;
}

export function leaveSubScreen(run) {
  if (run.map.currentNodeId) {
    const node = findNodeById(run.map, run.map.currentNodeId);
    if (node) node.completed = true;
    if (!run.map.clearedNodeIds.includes(run.map.currentNodeId)) {
      run.map.clearedNodeIds.push(run.map.currentNodeId);
    }
  }
  run.pendingShop = null;
  run.pendingEvent = null;
  run.screen = 'map';
}

export function applyCampfireAction(run, action, targetCardUid = null) {
  if (action === 'rest') {
    const heal = Math.max(6, Math.round(run.maxHp * 0.35));
    run.hp = Math.min(run.maxHp, run.hp + heal);
    leaveSubScreen(run);
    return { ok: true, message: `Rested peacefully (+${heal} HP).` };
  }
  if (action === 'hone' && targetCardUid) {
    const card = run.deck.find((c) => c.uid === targetCardUid && !c.upgraded);
    if (!card) return { ok: false, message: 'Pick an un-upgraded card.' };
    card.upgraded = true;
    leaveSubScreen(run);
    return { ok: true, message: `Honed ${CARD_DEFS[card.id].name}+!` };
  }
  if (action === 'stoke') {
    run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + 2);
    run.hp = Math.min(run.maxHp, run.hp + 2);
    leaveSubScreen(run);
    return { ok: true, message: 'Stoked the Valley Flame (+2 Flame, +2 HP).' };
  }
  return { ok: false, message: 'Invalid campfire action.' };
}

export function resolveEventChoice(run, choiceId) {
  const ev = run.pendingEvent;
  if (!ev) return { ok: false, message: 'No active event.' };
  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) return { ok: false, message: 'Choice not found.' };

  const rng = SeededRNG.fromState(run.rngState);
  let msg = '';

  switch (choice.action) {
    case 'sacrifice_hp_for_charm': {
      run.hp = Math.max(1, run.hp - choice.hpCost);
      const pool = SHOP_CHARM_IDS.filter((id) => !run.charms.includes(id));
      const cid = rng.pick(pool);
      if (cid) {
        grantCharm(run, cid);
        msg = `You gained ${CHARM_DEFS[cid].name}!`;
      } else {
        run.shards += 40;
        msg = 'You found 40 Sun-Shards!';
      }
      break;
    }
    case 'heal_hp': {
      run.hp = Math.min(run.maxHp, run.hp + choice.amount);
      msg = `Healed +${choice.amount} HP.`;
      break;
    }
    case 'gain_shards': {
      run.shards += choice.amount;
      msg = `Gained +${choice.amount} Sun-Shards.`;
      break;
    }
    case 'upgrade_for_shards': {
      if (run.shards < choice.cost) return { ok: false, message: 'Not enough Sun-Shards.' };
      run.shards -= choice.cost;
      const unup = run.deck.filter((c) => !c.upgraded);
      const card = rng.pick(unup);
      if (card) {
        card.upgraded = true;
        msg = `Honed ${CARD_DEFS[card.id].name}+!`;
      } else {
        msg = 'Your deck is already fully honed!';
      }
      break;
    }
    case 'remove_starter_for_shards': {
      if (run.shards < choice.cost) return { ok: false, message: 'Not enough Sun-Shards.' };
      const idx = run.deck.findIndex((c) => CARD_DEFS[c.id].rarity === 'starter');
      if (idx === -1) return { ok: false, message: 'No starter cards left to remove.' };
      run.shards -= choice.cost;
      const removed = run.deck.splice(idx, 1)[0];
      msg = `Removed ${CARD_DEFS[removed.id].name}.`;
      break;
    }
    case 'gain_flame': {
      run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + choice.amount);
      msg = `Valley Flame restored by +${choice.amount}.`;
      break;
    }
    case 'max_hp': {
      run.maxHp += choice.amount;
      run.hp += choice.amount;
      msg = `Gained +${choice.amount} Max HP!`;
      break;
    }
    case 'upgrade_for_hp': {
      run.hp = Math.max(1, run.hp - choice.hpCost);
      const card = rng.pick(run.deck.filter((c) => !c.upgraded));
      if (card) {
        card.upgraded = true;
        msg = `Honed ${CARD_DEFS[card.id].name}+!`;
      } else {
        msg = 'Nothing left to hone.';
      }
      break;
    }
    case 'shards_and_flame_for_hp': {
      run.hp = Math.max(1, run.hp - choice.hpCost);
      run.shards += choice.shards;
      run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + choice.flame);
      msg = `Gained +${choice.shards} Shards and +${choice.flame} Valley Flame!`;
      break;
    }
    case 'duplicate_card': {
      const pool = run.deck.filter((c) => CARD_DEFS[c.id].rarity !== 'starter');
      const src = rng.pick(pool.length > 0 ? pool : run.deck);
      run.deck.push(createCardInstance(src.id, src.upgraded, `c_${run.nextCardSeq++}`));
      msg = `Reflected a copy of ${CARD_DEFS[src.id].name}${src.upgraded ? '+' : ''}!`;
      break;
    }
    case 'remove_starter_free': {
      const idx = run.deck.findIndex((c) => CARD_DEFS[c.id].rarity === 'starter');
      if (idx >= 0) {
        const rem = run.deck.splice(idx, 1)[0];
        msg = `Washed away ${CARD_DEFS[rem.id].name}.`;
      } else {
        run.hp = Math.min(run.maxHp, run.hp + 4);
        msg = 'No starter cards remained; healed +4 HP instead.';
      }
      break;
    }
    case 'gain_upgraded_archetype_card': {
      const pool = REWARDABLE_CARD_IDS.filter((id) => CARD_DEFS[id].archetype === choice.archetype);
      const cid = rng.pick(pool);
      run.deck.push(createCardInstance(cid, true, `c_${run.nextCardSeq++}`));
      msg = `Added ${CARD_DEFS[cid].name}+ to your deck!`;
      break;
    }
    case 'buy_random_charm': {
      if (run.shards < choice.cost) return { ok: false, message: 'Not enough Sun-Shards.' };
      const pool = SHOP_CHARM_IDS.filter((id) => !run.charms.includes(id));
      const cid = rng.pick(pool);
      if (!cid) return { ok: false, message: 'No charms left.' };
      run.shards -= choice.cost;
      grantCharm(run, cid);
      msg = `Acquired ${CHARM_DEFS[cid].name}!`;
      break;
    }
    case 'charm_and_shards_for_hp': {
      run.hp = Math.max(1, run.hp - choice.hpCost);
      run.shards += choice.shards;
      const cid = rng.pick(SHOP_CHARM_IDS.filter((id) => !run.charms.includes(id)));
      if (cid) grantCharm(run, cid);
      msg = cid ? `Found ${CHARM_DEFS[cid].name} and +${choice.shards} Shards!` : `Found +${choice.shards} Shards!`;
      break;
    }
    case 'xp_and_shards': {
      run.bonusXp = (run.bonusXp || 0) + choice.xp;
      run.shards += choice.shards;
      msg = `Shared wisdom (+${choice.xp} XP, +${choice.shards} Shards).`;
      break;
    }
    case 'heal_and_flame': {
      run.hp = Math.min(run.maxHp, run.hp + choice.hp);
      run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + choice.flame);
      msg = `Rested (+${choice.hp} HP, +${choice.flame} Flame).`;
      break;
    }
    case 'heal_and_upgrade': {
      run.hp = Math.min(run.maxHp, run.hp + choice.hp);
      const card = rng.pick(run.deck.filter((c) => !c.upgraded));
      if (card) card.upgraded = true;
      msg = card ? `Healed +${choice.hp} HP & honed ${CARD_DEFS[card.id].name}+!` : `Healed +${choice.hp} HP.`;
      break;
    }
    case 'max_hp_and_flame': {
      run.maxHp += choice.hp;
      run.hp += choice.hp;
      run.valleyFlame = Math.min(run.maxValleyFlame, run.valleyFlame + choice.flame);
      msg = `Gained +${choice.hp} Max HP and +${choice.flame} Valley Flame!`;
      break;
    }
    case 'buy_rare_card': {
      if (run.shards < choice.cost) return { ok: false, message: 'Not enough Sun-Shards.' };
      run.shards -= choice.cost;
      const pool = REWARDABLE_CARD_IDS.filter((id) => CARD_DEFS[id].rarity === 'rare');
      const cid = rng.pick(pool);
      run.deck.push(createCardInstance(cid, false, `c_${run.nextCardSeq++}`));
      msg = `Claimed ${CARD_DEFS[cid].name}!`;
      break;
    }
    case 'upgrade_two_for_hp': {
      run.hp = Math.max(1, run.hp - choice.hpCost);
      let count = 0;
      for (let i = 0; i < 2; i++) {
        const card = rng.pick(run.deck.filter((c) => !c.upgraded));
        if (card) {
          card.upgraded = true;
          count++;
        }
      }
      msg = `Honed ${count} card${count === 1 ? '' : 's'}!`;
      break;
    }
  }

  run.rngState = rng.getState();
  leaveSubScreen(run);
  return { ok: true, message: msg };
}

export function computeRunScore(run) {
  const base =
    run.stats.battlesWon * 40 +
    run.stats.elitesWon * 50 +
    run.stats.bossesWon * 120 +
    run.stats.collisions * 12 +
    run.stats.drowned * 18 +
    run.stats.perfectHearths * 25 +
    (run.stats.victory ? 300 : 0);
  const blightBonus = Math.round(base * (run.blightLevel * 0.15));
  const total = base + blightBonus;
  const masteryXp = Math.max(10, Math.round(total / 12) + (run.bonusXp || 0));
  return { score: total, masteryXp };
}
