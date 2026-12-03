// Versioned localStorage persistence, profile progression, compendium, daily streaks, and achievements

import { getTodayDateKey } from './rng.js';
import { ACHIEVEMENTS } from './data/events.js';

const PROFILE_KEY = 'lp:hearthward:v1:profile';
const ACTIVE_RUN_KEY = 'lp:hearthward:v1:activeRun';

export function defaultSettings() {
  return {
    animSpeed: 'normal', // 'normal' | 'fast' | 'instant'
    showIntentArrows: true,
    showTerrainHints: true,
    quickCastSelf: true,
    screenShake: true,
    sfxEnabled: true,
    ambienceEnabled: false,
  };
}

function defaultProfile() {
  return {
    version: 1,
    muted: false,
    settings: defaultSettings(),
    tutorialDismissed: false,
    masteryXp: 0,
    runsPlayed: 0,
    runsWon: 0,
    act1Cleared: false,
    act2Cleared: false,
    highestBlightUnlocked: 0,
    highestBlightWon: -1,
    unlockedWardens: ['rowan'],
    discoveredCards: [],
    discoveredCharms: [],
    discoveredEnemies: [],
    achievements: [],
    daily: {
      lastCompletedDate: null,
      streak: 0,
      bestDailyScore: 0,
      completedDates: {},
    },
    history: [], // top 10 recent/best runs
    totalDrowned: 0,
    totalCollisions: 0,
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw);
    const settings = { ...defaultSettings(), ...(parsed.settings || {}) };
    if (parsed.settings?.sfxEnabled === undefined && parsed.muted !== undefined) {
      settings.sfxEnabled = !parsed.muted;
    }
    return {
      ...defaultProfile(),
      ...parsed,
      muted: !settings.sfxEnabled,
      settings,
      daily: { ...defaultProfile().daily, ...(parsed.daily || {}) },
    };
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function loadActiveRun() {
  try {
    const raw = localStorage.getItem(ACTIVE_RUN_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveActiveRun(run) {
  try {
    if (!run) {
      localStorage.removeItem(ACTIVE_RUN_KEY);
    } else {
      localStorage.setItem(ACTIVE_RUN_KEY, JSON.stringify(run));
    }
  } catch {
    // Ignore
  }
}

export function recordCompendiumFromRun(profile, run) {
  if (!run) return;
  const cardSet = new Set(profile.discoveredCards);
  for (const c of run.deck || []) cardSet.add(c.id);
  profile.discoveredCards = [...cardSet];

  const charmSet = new Set(profile.discoveredCharms);
  for (const ch of run.charms || []) charmSet.add(ch);
  profile.discoveredCharms = [...charmSet];

  if (run.activeBattle) {
    const enemySet = new Set(profile.discoveredEnemies);
    for (const e of run.activeBattle.enemies || []) enemySet.add(e.id);
    profile.discoveredEnemies = [...enemySet];
  }
}

export function evaluateAchievements(profile, run = null) {
  const unlocked = new Set(profile.achievements || []);
  const newlyUnlocked = [];

  const grant = (id) => {
    if (!unlocked.has(id)) {
      unlocked.add(id);
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) newlyUnlocked.push(def);
    }
  };

  if (run) {
    if (run.stats.battlesWon >= 1) grant('first_blood');
    if (run.stats.collisions >= 3) grant('domino_master');
    if (profile.totalDrowned >= 5 || run.stats.drowned >= 5) grant('river_warden');
    if (run.stats.perfectHearths >= 1) grant('perfect_hearth');
    if (run.stats.maxFlowTier >= 3) grant('flow_max');
    if (run.stats.act1Cleared || profile.act1Cleared) grant('act1_clear');
    if (run.stats.act2Cleared || profile.act2Cleared) grant('act2_clear');
    if ((run.charms || []).length >= 5) grant('charm_collector');
    if (run.stats.victory) {
      grant('victory_first');
      if (run.wardenId === 'lyra') grant('lyra_win');
      if (run.wardenId === 'bram') grant('bram_win');
      if (run.blightLevel >= 1) grant('blight_climber');
      if (run.blightLevel >= 5) grant('blight_5');
      if ((run.deck || []).length <= 14) grant('deck_curator');
    }
    if (run.isDaily && (run.stats.victory || run.screen === 'summary')) {
      grant('daily_player');
    }
  }

  if (profile.masteryXp >= 200) grant('mastery_200');

  profile.achievements = [...unlocked];
  return newlyUnlocked;
}

export function finalizeRunToProfile(profile, run, scoreInfo) {
  profile.runsPlayed += 1;
  profile.masteryXp += scoreInfo.masteryXp;
  profile.totalDrowned += run.stats.drowned || 0;
  profile.totalCollisions += run.stats.collisions || 0;

  if (run.stats.act1Cleared) profile.act1Cleared = true;
  if (run.stats.act2Cleared) profile.act2Cleared = true;

  if (run.stats.victory) {
    profile.runsWon += 1;
    if (run.blightLevel >= profile.highestBlightUnlocked && profile.highestBlightUnlocked < 10) {
      profile.highestBlightUnlocked = Math.min(10, run.blightLevel + 1);
    }
    if (run.blightLevel > profile.highestBlightWon) {
      profile.highestBlightWon = run.blightLevel;
    }
  }

  // Warden unlocks
  const wardens = new Set(profile.unlockedWardens || ['rowan']);
  if (profile.act1Cleared || profile.masteryXp >= 50) wardens.add('lyra');
  if (profile.runsWon >= 1 || profile.masteryXp >= 150) wardens.add('bram');
  profile.unlockedWardens = [...wardens];

  // Daily tracking
  if (run.isDaily) {
    const today = getTodayDateKey();
    const prev = profile.daily.lastCompletedDate;
    if (prev !== today) {
      // Check if yesterday was completed for streak
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yKey = getTodayDateKey(yesterday);
      profile.daily.streak = prev === yKey ? profile.daily.streak + 1 : 1;
      profile.daily.lastCompletedDate = today;
    }
    profile.daily.completedDates[today] = Math.max(
      profile.daily.completedDates[today] || 0,
      scoreInfo.score
    );
    profile.daily.bestDailyScore = Math.max(profile.daily.bestDailyScore || 0, scoreInfo.score);
  }

  recordCompendiumFromRun(profile, run);
  const newAch = evaluateAchievements(profile, run);

  profile.history.unshift({
    date: getTodayDateKey(),
    wardenId: run.wardenId,
    act: run.act,
    victory: Boolean(run.stats.victory),
    blightLevel: run.blightLevel,
    isDaily: Boolean(run.isDaily),
    score: scoreInfo.score,
    seed: run.seed,
  });
  profile.history = profile.history.slice(0, 10);

  saveProfile(profile);
  saveActiveRun(null);
  return newAch;
}
