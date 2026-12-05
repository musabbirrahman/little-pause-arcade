import * as THREE from 'three';
import { GRID_SIZE } from './config.js';

const cache = new Map();

function seededNoise(x, y, seed) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function makePixelTexture(key, size, painter, repeat = 1) {
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  painter(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  cache.set(key, tex);
  return tex;
}

function drawNoisyGrid(ctx, size, palette, seed) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = Math.floor(seededNoise(x, y, seed) * palette.length);
      ctx.fillStyle = palette[idx];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

export function getTextures() {
  return {
    grass: makePixelTexture('grass', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#6ba353', '#73ab5a', '#649a4d', '#7db362'], 1);
    }, GRID_SIZE),

    grassRaid: makePixelTexture('grassRaid', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#5c7046', '#52653f', '#667a4e', '#4d5d3b'], 2);
    }, GRID_SIZE),

    water: makePixelTexture('water', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#3d9cc2', '#47a9cf', '#358eb3', '#59b7db'], 12);
      ctx.fillStyle = '#8ee0f7';
      ctx.fillRect(2, 4, 4, 1);
      ctx.fillRect(9, 11, 5, 1);
    }),

    bridgeWood: makePixelTexture('bridgeWood', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#a47141', '#956436', '#b37e4c'], 13);
      ctx.fillStyle = '#6e4522';
      for (let x = 0; x < s; x += 4) ctx.fillRect(x, 0, 1, s);
    }),

    bark: makePixelTexture('bark', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#6f4b2f', '#5d3e26', '#7b5537'], 3);
      ctx.fillStyle = '#4c321d';
      ctx.fillRect(3, 0, 2, s);
      ctx.fillRect(10, 0, 2, s);
    }),

    leaves: makePixelTexture('leaves', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#3c7c41', '#488d4c', '#326b37', '#589d57'], 4);
    }),

    stone: makePixelTexture('stone', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#8f979e', '#7e868d', '#9ba3aa', '#6f777e'], 5);
    }),

    woodPlank: makePixelTexture('woodPlank', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#b88754', '#ab7b49', '#c2935f'], 6);
      ctx.fillStyle = '#8d6033';
      for (let y = 0; y < s; y += 4) ctx.fillRect(0, y, s, 1);
    }),

    wallStone: makePixelTexture('wallStone', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#9ea5ab', '#8e959c', '#adb4ba'], 7);
      ctx.fillStyle = '#6c7379';
      for (let y = 0; y < s; y += 4) {
        ctx.fillRect(0, y, s, 1);
        const offset = (y / 4) % 2 === 0 ? 0 : 4;
        for (let x = offset; x < s; x += 8) ctx.fillRect(x, y, 1, 4);
      }
    }),

    wallFortress: makePixelTexture('wallFortress', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#656f7a', '#57606b', '#737d89'], 8);
      ctx.fillStyle = '#424952';
      for (let y = 0; y < s; y += 4) ctx.fillRect(0, y, s, 1);
      ctx.fillStyle = '#d9b252';
      ctx.fillRect(0, 1, s, 2);
    }),

    roofTile: makePixelTexture('roofTile', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#b8543d', '#a84732', '#c76148'], 9);
      ctx.fillStyle = '#8b3725';
      for (let y = 0; y < s; y += 3) ctx.fillRect(0, y, s, 1);
    }),

    raidTimber: makePixelTexture('raidTimber', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#5c3d30', '#4f3327', '#6c493a'], 10);
      ctx.fillStyle = '#382219';
      for (let y = 0; y < s; y += 4) ctx.fillRect(0, y, s, 1);
    }),

    goldVault: makePixelTexture('goldVault', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#f2c44e', '#dfa935', '#ffd76b'], 11);
    }),

    ironOre: makePixelTexture('ironOre', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#4b525a', '#40464e', '#565e67'], 14);
      ctx.fillStyle = '#7ad2f0';
      ctx.fillRect(3, 3, 3, 3);
      ctx.fillRect(10, 9, 3, 2);
      ctx.fillStyle = '#c7f0ff';
      ctx.fillRect(4, 4, 1, 1);
      ctx.fillRect(11, 9, 1, 1);
    }),

    sand: makePixelTexture('sand', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#dfd0a1', '#d6c695', '#e6d8aa', '#cbb988'], 15);
    }),

    quarryFloor: makePixelTexture('quarryFloor', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#767f86', '#697279', '#818a91', '#5f676e'], 16);
    }),

    stonePath: makePixelTexture('stonePath', 16, (ctx, s) => {
      drawNoisyGrid(ctx, s, ['#6fa756', '#669d4f', '#77b05d'], 17);
      ctx.fillStyle = '#b9b49c';
      ctx.fillRect(2, 2, 5, 4);
      ctx.fillRect(9, 8, 5, 5);
      ctx.fillRect(3, 10, 4, 4);
      ctx.fillStyle = '#9e9982';
      ctx.fillRect(2, 5, 5, 1);
      ctx.fillRect(9, 12, 5, 1);
    }),
  };
}
