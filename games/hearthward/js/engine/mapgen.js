// Branching 6-row Act Map generator

export const ACT_THEMES = {
  1: {
    act: 1,
    name: 'Sunlit Meadow',
    subtitle: 'Act I · Dew & Briar',
    skyTop: '#cbe3d3',
    skyBottom: '#eef3dc',
    grassA: '#9ec488',
    grassB: '#8eb878',
    edgeDark: '#5b7d50',
    waterTop: '#63a7ad',
    waterDeep: '#3d7982',
  },
  2: {
    act: 2,
    name: 'Amber Bog',
    subtitle: 'Act II · Lantern Mist',
    skyTop: '#e7cba5',
    skyBottom: '#f4e8ce',
    grassA: '#b59f67',
    grassB: '#a18c56',
    edgeDark: '#695535',
    waterTop: '#5b8a78',
    waterDeep: '#385c52',
  },
  3: {
    act: 3,
    name: 'Frostlit Spire',
    subtitle: 'Act III · Twilight Ridge',
    skyTop: '#a3b8d9',
    skyBottom: '#dce5f2',
    grassA: '#7a8ea8',
    grassB: '#6a7d96',
    edgeDark: '#414f66',
    waterTop: '#4c7399',
    waterDeep: '#2e4a69',
  },
};

export const NODE_INFO = {
  skirmish: { type: 'skirmish', label: 'Skirmish', icon: '⚔️', desc: 'Tactical battle with Card & Shard rewards.' },
  elite: { type: 'elite', label: 'Elite Hunt', icon: '💀', desc: 'Fierce foes guarding a guaranteed Charm.' },
  event: { type: 'event', label: 'Woodland Event', icon: '🌿', desc: 'A quiet encounter with meaningful choices.' },
  campfire: { type: 'campfire', label: 'Campfire', icon: '🏕️', desc: 'Rest to heal HP, hone a card, or stoke Valley Flame.' },
  shop: { type: 'shop', label: 'Peddler Cart', icon: '🛒', desc: 'Spend Sun-Shards on cards, Charms, and removals.' },
  boss: { type: 'boss', label: 'Act Guardian', icon: '👑', desc: 'Defeat the seasonal Boss to advance.' },
};

export function generateActMap(act, rng, blightLevel = 0) {
  // 6 rows: row 0 (3 skirmishes), rows 1-4 (3 nodes each), row 5 (1 boss)
  const rows = [];

  for (let r = 0; r < 5; r++) {
    const rowNodes = [];
    for (let c = 0; c < 3; c++) {
      let type = 'skirmish';
      if (r === 0) {
        type = 'skirmish';
      } else if (r === 4) {
        // Always include a campfire before Boss
        type = c === 1 ? 'campfire' : rng.chance(0.5) ? 'campfire' : 'shop';
      } else if (r === 2) {
        // Mid-act: mix of shop, elite, event, skirmish
        if (c === 0) type = 'shop';
        else if (c === 1) type = blightLevel >= 2 ? 'elite' : rng.pick(['elite', 'event']);
        else type = rng.pick(['event', 'skirmish']);
      } else if (r === 1) {
        type = rng.pick(['skirmish', 'event', 'skirmish', 'elite']);
      } else if (r === 3) {
        type = c === 1 ? 'elite' : rng.pick(['skirmish', 'event', 'elite']);
      }

      rowNodes.push({
        id: `a${act}_r${r}_c${c}`,
        act,
        row: r,
        col: c,
        type,
        next: [],
        completed: false,
      });
    }
    rows.push(rowNodes);
  }

  // Boss row 5
  const bossNode = {
    id: `a${act}_r5_c1`,
    act,
    row: 5,
    col: 1,
    type: 'boss',
    next: [],
    completed: false,
  };
  rows.push([bossNode]);

  // Connect rows cleanly without crossing paths: each node connects to same col and optionally +/-1
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const node = rows[r][c];
      const targets = new Set([rows[r + 1][c].id]);
      if (c > 0 && rng.chance(0.45)) targets.add(rows[r + 1][c - 1].id);
      if (c < 2 && rng.chance(0.45)) targets.add(rows[r + 1][c + 1].id);
      node.next = [...targets];
    }
    // Ensure every node in row r+1 has at least one incoming edge
    for (let c = 0; c < 3; c++) {
      const targetId = rows[r + 1][c].id;
      const hasIncoming = rows[r].some((n) => n.next.includes(targetId));
      if (!hasIncoming) {
        rows[r][c].next.push(targetId);
      }
    }
  }

  // Row 4 connects to Boss
  for (const node of rows[4]) {
    node.next = [bossNode.id];
  }

  return {
    act,
    theme: ACT_THEMES[act],
    rows,
    currentNodeId: null,
    clearedNodeIds: [],
  };
}

export function getAvailableNodeIds(map) {
  if (!map) return [];
  if (!map.currentNodeId) {
    return map.rows[0].map((n) => n.id);
  }
  const cur = findNodeById(map, map.currentNodeId);
  if (!cur) return [];
  return cur.next.slice();
}

export function findNodeById(map, nodeId) {
  for (const row of map.rows) {
    for (const n of row) {
      if (n.id === nodeId) return n;
    }
  }
  return null;
}
