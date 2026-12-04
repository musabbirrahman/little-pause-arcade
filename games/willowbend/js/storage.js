// Persistent localStorage profile & active valley run serialization for Willowbend

const PROFILE_KEY = 'wb_profile_v1';
const RUN_KEY = 'wb_active_run_v1';

const DEFAULT_PROFILE = {
  bestClassicScore: 0,
  bestDailyScores: {},
  totalTilesPlaced: 0,
  totalQuestsCompleted: 0,
  runsPlayed: 0,
  unlockedSeasons: ['spring'],
  achievements: [],
  tutorialDismissed: false,
  settings: {
    sfxEnabled: true,
    ambienceEnabled: false,
    showGridHints: true,
    autoTimeCycle: true,
    quickPlaceTouch: false,
  },
};

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return structuredCloneSafe(DEFAULT_PROFILE);
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      bestDailyScores: { ...(parsed.bestDailyScores || {}) },
      unlockedSeasons: Array.isArray(parsed.unlockedSeasons) ? parsed.unlockedSeasons : ['spring'],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      settings: {
        ...DEFAULT_PROFILE.settings,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return structuredCloneSafe(DEFAULT_PROFILE);
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {}
}

export function loadActiveRun() {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const run = JSON.parse(raw);
    if (!run || !run.board || run.finished) return null;
    return run;
  } catch {
    return null;
  }
}

export function saveActiveRun(run) {
  try {
    if (!run || run.finished) {
      localStorage.removeItem(RUN_KEY);
      return;
    }
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
  } catch {}
}

export function clearActiveRun() {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch {}
}

export function recordRunToProfile(profile, run, summary) {
  profile.runsPlayed = (profile.runsPlayed || 0) + 1;
  profile.totalTilesPlaced = (profile.totalTilesPlaced || 0) + (run.stats?.tilesPlaced || 0);
  profile.totalQuestsCompleted = (profile.totalQuestsCompleted || 0) + (run.stats?.questsCompleted || 0);

  if (run.mode === 'classic') {
    profile.bestClassicScore = Math.max(profile.bestClassicScore || 0, run.score || 0);
  } else if (run.mode === 'daily') {
    const prev = profile.bestDailyScores[run.seed] || 0;
    profile.bestDailyScores[run.seed] = Math.max(prev, run.score || 0);
  }

  const newlyUnlockedSeasons = [];
  for (const s of summary.unlockedSeasons || []) {
    if (!profile.unlockedSeasons.includes(s)) {
      profile.unlockedSeasons.push(s);
      newlyUnlockedSeasons.push(s);
    }
  }

  const newlyEarnedAchievements = [];
  for (const aid of summary.earnedAchievements || []) {
    if (!profile.achievements.includes(aid)) {
      profile.achievements.push(aid);
      newlyEarnedAchievements.push(aid);
    }
  }

  saveProfile(profile);
  return { newlyUnlockedSeasons, newlyEarnedAchievements };
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}
