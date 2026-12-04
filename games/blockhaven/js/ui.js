import { BUILDINGS, MERCHANT_OFFERS, QUESTS, RAID_CAMPS, UPGRADES } from './config.js';
import { audio } from './audio.js';
import { hasSavedGame } from './state.js';

export class GameUI {
  constructor(state, engine, callbacks) {
    this.state = state;
    this.engine = engine;
    this.cb = callbacks;

    this.el = {
      phaseBadge: document.getElementById('phase-badge'),
      hpText: document.getElementById('hp-text'),
      resWood: document.getElementById('res-wood'),
      resStone: document.getElementById('res-stone'),
      resIron: document.getElementById('res-iron'),
      resLoot: document.getElementById('res-loot'),
      objective: document.getElementById('objective-pill'),
      btnMute: document.getElementById('btn-mute'),
      btnHelp: document.getElementById('btn-help'),
      btnBuild: document.getElementById('btn-build'),
      btnUpgrades: document.getElementById('btn-upgrades'),
      btnQuests: document.getElementById('btn-quests'),
      questBadge: document.getElementById('quest-badge'),
      btnRaid: document.getElementById('btn-raid'),
      btnNight: document.getElementById('btn-night'),
      btnRepair: document.getElementById('btn-repair'),
      btnMerchant: document.getElementById('btn-merchant'),
      btnReturn: document.getElementById('btn-return-village'),
      btnDash: document.getElementById('btn-dash'),
      btnBow: document.getElementById('btn-bow'),
      bossBar: document.getElementById('boss-bar'),
      bossName: document.getElementById('boss-name'),
      bossHpTxt: document.getElementById('boss-hp-txt'),
      bossHpFill: document.getElementById('boss-hp-fill'),
      drawerBuild: document.getElementById('drawer-build'),
      buildCards: document.getElementById('build-cards'),
      btnBuildClose: document.getElementById('btn-build-close'),
      drawerUpgrades: document.getElementById('drawer-upgrades'),
      upgradeList: document.getElementById('upgrade-list'),
      btnUpgradesClose: document.getElementById('btn-upgrades-close'),
      btnPlace: document.getElementById('btn-place'),
      btnAction: document.getElementById('btn-action'),
      actionIcon: document.getElementById('action-icon'),
      actionLabel: document.getElementById('action-label'),
      overlayTitle: document.getElementById('overlay-title'),
      btnStartGame: document.getElementById('btn-start-game'),
      btnNewGame: document.getElementById('btn-new-game'),
      overlayModal: document.getElementById('overlay-modal'),
      overlayModalCard: document.getElementById('overlay-modal-card'),
      toast: document.getElementById('toast'),
    };

    this.toastTimer = 0;
    this.lastRenderSig = '';
    this.bindEvents();
    this.syncTitleButtons();
    this.syncMuteIcon();
  }

  setState(newState) {
    this.state = newState;
    this.engine.state = newState;
    this.lastRenderSig = '';
  }

  bindEvents() {
    const stop = (e) => e.stopPropagation();

    this.el.btnMute.addEventListener('click', (e) => {
      stop(e);
      audio.setMuted(!audio.muted);
      this.syncMuteIcon();
    });

    this.el.btnHelp.addEventListener('click', (e) => {
      stop(e);
      this.showHelpModal();
    });

    this.el.btnBuild.addEventListener('click', (e) => {
      stop(e);
      this.toggleBuildMode();
    });

    this.el.btnBuildClose.addEventListener('click', (e) => {
      stop(e);
      this.state.buildMode = false;
    });

    this.el.btnUpgrades.addEventListener('click', (e) => {
      stop(e);
      this.toggleUpgrades();
    });

    this.el.btnQuests.addEventListener('click', (e) => {
      stop(e);
      this.showQuestsModal();
    });

    this.el.btnUpgradesClose.addEventListener('click', (e) => {
      stop(e);
      this.el.drawerUpgrades.hidden = true;
    });

    this.el.drawerUpgrades.addEventListener('click', (e) => {
      if (e.target === this.el.drawerUpgrades) this.el.drawerUpgrades.hidden = true;
    });

    this.el.btnNight.addEventListener('click', (e) => {
      stop(e);
      this.engine.startNight();
    });

    this.el.btnRaid.addEventListener('click', (e) => {
      stop(e);
      this.showRaidMapModal();
    });

    this.el.btnRepair.addEventListener('click', (e) => {
      stop(e);
      this.engine.repairAllBuildings();
    });

    this.el.btnMerchant.addEventListener('click', (e) => {
      stop(e);
      this.showMerchantModal();
    });

    this.el.btnReturn.addEventListener('click', (e) => {
      stop(e);
      this.engine.returnFromRaid(false);
    });

    this.el.btnPlace.addEventListener('click', (e) => {
      stop(e);
      this.engine.placeBuilding(this.state.selectedBuild, this.state.ghostTile.gx, this.state.ghostTile.gz);
    });

    this.el.btnStartGame.addEventListener('click', () => {
      this.cb.onBeginOrContinue();
    });

    this.el.btnNewGame.addEventListener('click', () => {
      this.cb.onNewVillage();
    });
  }

  syncMuteIcon() {
    this.el.btnMute.textContent = audio.muted ? '🔇' : '🔊';
  }

  syncTitleButtons() {
    const hasSave = hasSavedGame();
    this.el.btnStartGame.textContent = hasSave ? 'Continue Village' : 'Begin Village';
    this.el.btnNewGame.hidden = !hasSave;
  }

  hideTitle() {
    this.el.overlayTitle.hidden = true;
  }

  toggleBuildMode() {
    if (this.state.mode !== 'VILLAGE' || this.state.phase === 'NIGHT') {
      this.showToast('Build mode is available during Daylight');
      return;
    }
    this.state.buildMode = !this.state.buildMode;
    if (this.state.buildMode && !this.engine.getVillageStorehouse()) {
      this.state.selectedBuild = 'storehouse';
    } else if (this.state.buildMode && this.state.selectedBuild === 'storehouse' && this.engine.getVillageStorehouse()) {
      this.state.selectedBuild = 'wall';
    }
  }

  selectBuild(type) {
    if (this.state.mode !== 'VILLAGE' || this.state.phase === 'NIGHT') return;
    this.state.buildMode = true;
    this.state.selectedBuild = type;
    this.lastRenderSig = '';
  }

  toggleUpgrades() {
    if (this.state.mode === 'TITLE' || this.state.mode === 'GAME_OVER') return;
    const willOpen = this.el.drawerUpgrades.hidden;
    if (willOpen) {
      this.state.buildMode = false;
      this.renderUpgradesList();
    }
    this.el.drawerUpgrades.hidden = !willOpen;
  }

  showToast(msg) {
    this.el.toast.textContent = msg;
    this.el.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.hidden = true;
    }, 2600);
  }

  renderBuildCards() {
    const hasStorehouse = !!this.engine.getVillageStorehouse();
    const hallLvl = this.state.upgrades.storehouse;
    const res = this.state.resources;

    const order = [
      'storehouse',
      'wall',
      'gate',
      'tower',
      'trap',
      'lumbermill',
      'quarry',
      'barracks',
      'mortar',
      'frost',
    ];

    const opts = order.map((id) => {
      const def = BUILDINGS[id];
      const count = this.state.buildings.filter((b) => b.type === id).length;
      const cap = def.unique ? 1 : typeof def.cap === 'function' ? def.cap(hallLvl) : 999;
      const locked = (def.reqHall || 1) > hallLvl;
      const maxed = count >= cap;

      let name = def.name;
      const ironPart = def.iron ? `·${def.iron}I` : '';
      let cost = `${def.wood}W·${def.stone}S${ironPart}`;
      let canAfford =
        !locked &&
        !maxed &&
        res.wood >= def.wood &&
        res.stone >= def.stone &&
        res.iron >= (def.iron || 0);

      if (id === 'storehouse' && hasStorehouse) {
        name = 'Hall Built';
        cost = '1 Max';
        canAfford = false;
      } else if (locked) {
        cost = `🔒 Hall Lv.${def.reqHall}`;
      } else if (maxed) {
        cost = `${count}/${cap} Max`;
      } else if (cap < 99) {
        cost = `${def.wood}W·${def.stone}S${ironPart} (${count}/${cap})`;
      }

      return { id, icon: def.icon, name, cost, canAfford };
    });

    opts.push({
      id: 'demolish',
      icon: '💥',
      name: 'Demolish',
      cost: '+50% back',
      canAfford: true,
    });

    this.el.buildCards.innerHTML = opts
      .map(
        (o) => `<button type="button" class="build-card${this.state.selectedBuild === o.id ? ' is-selected' : ''}${
          o.canAfford ? '' : ' is-unaffordable'
        }" data-build="${o.id}">
          <span class="build-card-ico">${o.icon}</span>
          <span class="build-card-name">${o.name}</span>
          <span class="build-card-cost">${o.cost}</span>
        </button>`
      )
      .join('');

    this.el.buildCards.querySelectorAll('[data-build]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectBuild(btn.dataset.build);
      });
    });
  }

  renderUpgradesList() {
    const rows = Object.values(UPGRADES).map((u) => {
      const lvl = this.state.upgrades[u.id];
      const isMax = lvl >= u.maxLevel;
      const cost = isMax ? 0 : u.costs[lvl];
      const canBuy = !isMax && this.state.resources.loot >= cost;
      return `<div class="upgrade-row">
        <div class="upgrade-info">
          <h3>${u.icon} ${u.name} · Lv.${lvl}/${u.maxLevel}</h3>
          <p>${u.desc(lvl)}</p>
        </div>
        <button type="button" class="upgrade-btn${isMax ? ' is-max' : ''}" data-upg="${u.id}" ${
        isMax || !canBuy ? 'disabled' : ''
      }>${isMax ? 'MAX' : `🪙 ${cost}`}</button>
      </div>`;
    });
    this.el.upgradeList.innerHTML = rows.join('');
    this.el.upgradeList.querySelectorAll('[data-upg]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.engine.buyUpgrade(btn.dataset.upg)) {
          this.renderUpgradesList();
        }
      });
    });
  }

  showHelpModal() {
    this.el.overlayModalCard.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>How to Play Blockhaven</h2>
          <p class="panel-sub">Build from empty land, defend the nights, and raid for loot.</p>
        </div>
        <button id="help-close" class="close-btn" type="button">✕</button>
      </div>
      <ul class="info-list">
        <li><b>Move:</b> WASD / Arrow keys, or drag the bottom-left touch stick.</li>
        <li><b>Mine &amp; Cleave:</b> Hold Space, left-click, or hold <b>MINE / SWING</b> near trees, rocks, Iron veins, chests, or goblins. Every 3rd combat swing triggers a 360° <b>Spin Cleave</b>!</li>
        <li><b>Dash &amp; Bow:</b> Press <b>Shift</b> (💨) to Dash dodge, and <b>C</b> / Right-Click (🏹) to fire Bow arrows.</li>
        <li><b>Build &amp; Trade:</b> Tap <b>Build (B)</b> to place walls, gates, traps, mills, barracks, &amp; turrets. On Day 2+, tap <b>Trade</b> to barter with the Traveling Merchant!</li>
        <li><b>Raid:</b> Tap <b>Raid (R)</b> during Daylight to smash the Goblin Camp Vault and spend Loot in <b>Upgrades (U)</b>.</li>
      </ul>
      <button id="help-ok" class="btn-hero" type="button">Back to Game</button>
    `;
    this.el.overlayModal.hidden = false;
    const close = () => {
      this.el.overlayModal.hidden = true;
    };
    document.getElementById('help-close').onclick = close;
    document.getElementById('help-ok').onclick = close;
  }

  showMerchantModal() {
    const res = this.state.resources;
    const rows = MERCHANT_OFFERS.map((o) => {
      const canBuy = Object.entries(o.cost).every(([k, v]) => (res[k] || 0) >= v);
      const costStr = Object.entries(o.cost)
        .map(([k, v]) => `${v} ${k[0].toUpperCase() + k.slice(1)}`)
        .join(' + ');
      return `<div class="upgrade-row">
        <div class="upgrade-info">
          <h3>${o.label}</h3>
          <p>${o.desc}</p>
        </div>
        <button type="button" class="upgrade-btn" data-offer="${o.id}" ${canBuy ? '' : 'disabled'}>${costStr}</button>
      </div>`;
    }).join('');

    this.el.overlayModalCard.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Traveling Merchant</h2>
          <p class="panel-sub">Wood: ${res.wood} · Stone: ${res.stone} · Iron: ${res.iron} · Loot: ${res.loot}</p>
        </div>
        <button id="merch-close" class="close-btn" type="button">✕</button>
      </div>
      <div class="upgrade-list">${rows}</div>
    `;
    this.el.overlayModal.hidden = false;
    document.getElementById('merch-close').onclick = () => {
      this.el.overlayModal.hidden = true;
    };
    this.el.overlayModalCard.querySelectorAll('[data-offer]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.engine.buyMerchantOffer(btn.dataset.offer)) {
          this.showMerchantModal();
        }
      });
    });
  }

  showQuestsModal() {
    if (this.state.mode === 'TITLE' || this.state.mode === 'GAME_OVER') return;
    this.state.buildMode = false;
    const claimed = this.state.claimedQuests || [];
    const rows = QUESTS.map((q) => {
      const isClaimed = claimed.includes(q.id);
      const isDone = q.check(this.state);
      const rewards = [];
      if (q.reward.wood) rewards.push(`+${q.reward.wood}W`);
      if (q.reward.stone) rewards.push(`+${q.reward.stone}S`);
      if (q.reward.iron) rewards.push(`+${q.reward.iron}🔷`);
      if (q.reward.loot) rewards.push(`+${q.reward.loot}🪙`);

      return `<div class="upgrade-row">
        <div class="upgrade-info">
          <h3>${isClaimed ? '✅ ' : isDone ? '⭐ ' : ''}${q.title}</h3>
          <p>${q.desc} · <b>${rewards.join(' ')}</b></p>
        </div>
        <button type="button" class="upgrade-btn${isClaimed ? ' is-max' : ''}" data-quest="${q.id}" ${
        isClaimed || !isDone ? 'disabled' : ''
      }>${isClaimed ? 'Claimed' : isDone ? 'Claim!' : 'Active'}</button>
      </div>`;
    }).join('');

    this.el.overlayModalCard.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Village Quests</h2>
          <p class="panel-sub">Completed: ${claimed.length} / ${QUESTS.length} · Claim milestone rewards!</p>
        </div>
        <button id="quest-close" class="close-btn" type="button">✕</button>
      </div>
      <div class="upgrade-list">${rows}</div>
    `;
    this.el.overlayModal.hidden = false;
    document.getElementById('quest-close').onclick = () => {
      this.el.overlayModal.hidden = true;
    };
    this.el.overlayModalCard.querySelectorAll('[data-quest]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.engine.claimQuest(btn.dataset.quest)) {
          this.showQuestsModal();
        }
      });
    });
  }

  showRaidMapModal() {
    if (this.state.mode !== 'VILLAGE' || this.state.phase !== 'DAY') {
      this.showToast('You can raid during Daylight after building your Storehouse');
      return;
    }
    const cleared = this.state.clearedCamps || [];
    const alliesCount = (this.state.allies || []).length;
    const rows = RAID_CAMPS.map((c) => {
      const isCleared = cleared.includes(c.id);
      const unlocked = c.id === 1 || cleared.includes(c.id - 1);
      const stars = '★'.repeat(c.stars);
      const rewardStr = `🪙 ${c.lootReward}${c.ironReward ? ` · 🔷 ${c.ironReward}` : ''}`;
      return `<div class="upgrade-row">
        <div class="upgrade-info">
          <h3>${c.id}. ${c.name} <span style="color:#d4822a">${stars}</span></h3>
          <p>${c.desc} · <b>${rewardStr}</b></p>
        </div>
        <button type="button" class="upgrade-btn${isCleared ? ' is-max' : ''}" data-camp="${c.id}" ${
        unlocked ? '' : 'disabled'
      }>${!unlocked ? `🔒 Clear #${c.id - 1}` : isCleared ? 'Raid Again' : '⚔️ Raid'}</button>
      </div>`;
    }).join('');

    this.el.overlayModalCard.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Raid Campaign Map</h2>
          <p class="panel-sub">🛡️ Raid Squad: <b>${alliesCount}</b> Barracks ${alliesCount === 1 ? 'ally' : 'allies'} ready to march with you.</p>
        </div>
        <button id="raidmap-close" class="close-btn" type="button">✕</button>
      </div>
      <div class="upgrade-list">${rows}</div>
    `;
    this.el.overlayModal.hidden = false;
    document.getElementById('raidmap-close').onclick = () => {
      this.el.overlayModal.hidden = true;
    };
    this.el.overlayModalCard.querySelectorAll('[data-camp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.el.overlayModal.hidden = true;
        this.engine.startRaid(Number(btn.dataset.camp));
      });
    });
  }

  showRaidVictoryModal(info) {
    const totalLoot = typeof info === 'object' ? info.loot : info;
    const ironGain = typeof info === 'object' ? (info.iron || 0) : 0;
    const campName = typeof info === 'object' ? (info.campName || 'Goblin Camp') : `Camp Tier ${this.state.raidTier - 1}`;
    this.el.overlayModalCard.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>Goblin Vault Smashed!</h2>
          <p class="panel-sub">${campName} conquered.</p>
        </div>
      </div>
      <div class="stats-grid">
        <div class="stat-box"><strong>+${totalLoot} 🪙</strong><span>Camp Loot</span></div>
        <div class="stat-box"><strong>${ironGain > 0 ? `+${ironGain} 🔷` : `${this.state.raidsWon}`}</strong><span>${ironGain > 0 ? 'Iron Bonus' : 'Raids Won'}</span></div>
      </div>
      <p class="panel-sub" style="margin-bottom:14px">Walk near any remaining gold coins to collect them, or return home now to spend your Loot on upgrades.</p>
      <div class="title-actions">
        <button id="rv-return" class="btn-hero" type="button">Return to Village</button>
        <button id="rv-stay" class="btn-secondary" type="button">Stay &amp; Grab Remaining Coins</button>
      </div>
    `;
    this.el.overlayModal.hidden = false;
    document.getElementById('rv-return').onclick = () => {
      this.el.overlayModal.hidden = true;
      this.engine.returnFromRaid(false);
    };
    document.getElementById('rv-stay').onclick = () => {
      this.el.overlayModal.hidden = true;
    };
  }

  showGameOverModal() {
    this.el.overlayModalCard.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>The Village Has Fallen</h2>
          <p class="panel-sub">Goblins overwhelmed your Storehouse on Night ${this.state.day}.</p>
        </div>
      </div>
      <div class="stats-grid">
        <div class="stat-box"><strong>${this.state.nightsSurvived}</strong><span>Nights Survived</span></div>
        <div class="stat-box"><strong>${this.state.goblinsDefeated}</strong><span>Goblins Defeated</span></div>
        <div class="stat-box"><strong>${this.state.raidsWon}</strong><span>Raids Won</span></div>
        <div class="stat-box"><strong>${this.state.resources.loot}</strong><span>Loot Held</span></div>
      </div>
      <button id="go-restart" class="btn-hero" type="button">Rebuild Village</button>
    `;
    this.el.overlayModal.hidden = false;
    document.getElementById('go-restart').onclick = () => {
      this.el.overlayModal.hidden = true;
      this.cb.onNewVillage();
    };
  }

  closeModals() {
    if (!this.el.overlayModal.hidden) {
      this.el.overlayModal.hidden = true;
      return true;
    }
    if (!this.el.drawerUpgrades.hidden) {
      this.el.drawerUpgrades.hidden = true;
      return true;
    }
    if (this.state.buildMode) {
      this.state.buildMode = false;
      return true;
    }
    return false;
  }

  update() {
    const s = this.state;
    const hasStorehouse = !!this.engine.getVillageStorehouse();
    const damagedCount = s.buildings.filter((b) => b.hp < b.maxHp).length;

    // Phase badge
    this.el.phaseBadge.classList.remove('is-night', 'is-raid');
    if (s.mode === 'RAID') {
      this.el.phaseBadge.textContent = `RAID · ${s.raidData?.campName || `CAMP ${s.raidTier}`}`;
      this.el.phaseBadge.classList.add('is-raid');
    } else if (s.phase === 'FOUNDING') {
      this.el.phaseBadge.textContent = `DAY ${s.day} · START`;
    } else if (s.phase === 'DAY') {
      const sec = Math.max(0, Math.ceil(s.dayTimer));
      this.el.phaseBadge.textContent = `DAY ${s.day} · ${sec}s`;
    } else {
      const rem = s.waveQueue.length + s.goblins.length;
      this.el.phaseBadge.textContent = `NIGHT ${s.day} · ${rem} LEFT`;
      this.el.phaseBadge.classList.add('is-night');
    }

    this.el.hpText.textContent = `${Math.ceil(s.player.hp)}`;
    this.el.resWood.textContent = `${s.resources.wood}`;
    this.el.resStone.textContent = `${s.resources.stone}`;
    this.el.resIron.textContent = `${s.resources.iron}`;
    this.el.resLoot.textContent = `${s.resources.loot}`;

    // Objective prompt
    if (s.mode === 'RAID') {
      this.el.objective.textContent = s.raidData?.storehouseDestroyed
        ? 'Vault smashed! Grab coins & tap Return'
        : 'Break into the camp and smash the Goblin Vault!';
    } else if (s.phase === 'FOUNDING') {
      if (s.resources.wood >= 4 && s.resources.stone >= 2) {
        this.el.objective.textContent = 'Open Build (B) and place your Storehouse (4W · 2S)';
      } else {
        this.el.objective.textContent = 'Mine trees & rocks for 4 Wood & 2 Stone to start';
      }
    } else if (s.phase === 'DAY') {
      this.el.objective.textContent = 'Build Walls & Towers, Raid for Loot, or start Night';
    } else {
      this.el.objective.textContent = 'Defend your Storehouse! Swing beside your towers!';
    }

    // Contextual pills
    const inVillageDay = s.mode === 'VILLAGE' && (s.phase === 'FOUNDING' || s.phase === 'DAY');
    this.el.btnBuild.hidden = !inVillageDay;
    this.el.btnBuild.classList.toggle('is-active', s.buildMode);
    this.el.btnUpgrades.hidden = s.mode === 'RAID';
    this.el.btnQuests.hidden = s.mode === 'RAID';
    const claimableCount = this.engine.getClaimableQuests().length;
    this.el.questBadge.hidden = claimableCount === 0;
    this.el.questBadge.textContent = `${claimableCount}`;
    this.el.btnRaid.hidden = !(s.mode === 'VILLAGE' && s.phase === 'DAY');
    this.el.btnNight.hidden = !(s.mode === 'VILLAGE' && s.phase === 'DAY');
    this.el.btnRepair.hidden = !(inVillageDay && damagedCount > 0);
    this.el.btnMerchant.hidden = !(s.mode === 'VILLAGE' && s.phase === 'DAY' && s.merchant?.active);
    this.el.btnReturn.hidden = s.mode !== 'RAID';

    this.el.btnDash?.classList.toggle('is-cooling', s.player.dashCooldown > 0);
    this.el.btnBow?.classList.toggle('is-cooling', s.player.bowCooldown > 0 || s.buildMode);

    this.el.drawerBuild.hidden = !(s.mode === 'VILLAGE' && s.buildMode);
    this.el.btnPlace.hidden = !(s.mode === 'VILLAGE' && s.buildMode);

    // Dynamic action button label
    const combatMode = s.mode === 'RAID' || s.phase === 'NIGHT';
    this.el.btnAction.classList.toggle('is-combat', combatMode);
    this.el.actionIcon.textContent = combatMode ? '🪓' : '⛏️';
    this.el.actionLabel.textContent = combatMode ? 'SWING' : 'MINE';

    // Boss Health Bar
    const activeEnemies =
      s.mode === 'RAID' && s.raidData
        ? s.raidData.guards
        : s.phase === 'NIGHT'
        ? s.goblins
        : [];
    const boss = activeEnemies.find((g) => g.kind === 'boss' && g.hp > 0);
    if (boss) {
      this.el.bossBar.hidden = false;
      this.el.bossName.textContent = `👑 ${(boss.name || 'Goblin Boss').toUpperCase()}`;
      this.el.bossHpTxt.textContent = `${Math.ceil(boss.hp)} / ${boss.maxHp}`;
      this.el.bossHpFill.style.width = `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`;
    } else {
      this.el.bossBar.hidden = true;
    }

    // Re-render build cards only when relevant state changes
    const sig = `${s.buildMode}|${s.selectedBuild}|${hasStorehouse}|${s.upgrades.storehouse}|${s.buildings.length}|${s.resources.wood}|${s.resources.stone}|${s.resources.iron}`;
    if (s.buildMode && sig !== this.lastRenderSig) {
      this.lastRenderSig = sig;
      this.renderBuildCards();
    }
  }
}
