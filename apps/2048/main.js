// 입력, 렌더링, 저장을 담당한다. 게임 규칙은 game.js에 있다.

import {
  addRandomTile, canMove, createCells, hasWon, move, parseSaved, serialize,
} from './game.js';

const BEST_KEY = '2048:best';
const STATE_KEY = '2048:state';
const SLIDE_MS = 120; // style.css의 --motion-duration과 맞춘다
const SWIPE_DISTANCE = 24;
const KEY_DIRECTIONS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

const boardElement = document.getElementById('board');
const tilesElement = document.getElementById('tiles');
const scoreElement = document.getElementById('score');
const bestElement = document.getElementById('best');
const liveElement = document.getElementById('live');
const overlayElement = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const continueButton = document.getElementById('continue');
const overlayNewGameButton = document.getElementById('overlay-new-game');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = null;
let best = 0;

/* ---------- 저장 ---------- */

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없으면 메모리에서만 진행한다
  }
}

function saveGame() {
  writeStorage(STATE_KEY, serialize(game));
  writeStorage(BEST_KEY, String(best));
}

function loadBest() {
  const text = readStorage(BEST_KEY);
  const value = /^\d+$/.test(text ?? '') ? Number(text) : 0;
  return Number.isSafeInteger(value) ? value : 0;
}

/* ---------- 타일 렌더링 ---------- */

const tileElements = new Map(); // 타일 id → 요소
let leavingElements = []; // 합쳐져 사라지는 중인 요소
let slideTimer = null;

function setTilePosition(element, index) {
  element.style.setProperty('--col', index % 4);
  element.style.setProperty('--row', Math.floor(index / 4));
}

function setTileValue(element, value) {
  element.textContent = value;
  element.dataset.value = value;
  element.dataset.digits = String(value).length;
}

// 현재 게임 상태대로 타일을 맞춘다. 새 타일과 합쳐진 타일에는 효과를 준다.
function settleTiles() {
  clearTimeout(slideTimer);
  slideTimer = null;
  leavingElements.forEach((element) => element.remove());
  leavingElements = [];

  game.cells.forEach((tile, index) => {
    if (!tile) return;
    const element = tileElements.get(tile.id);

    if (!element) {
      const created = document.createElement('div');
      created.className = 'tile tile-new';
      setTileValue(created, tile.value);
      setTilePosition(created, index);
      tileElements.set(tile.id, created);
      tilesElement.append(created);
    } else if (element.dataset.value !== String(tile.value)) {
      setTileValue(element, tile.value);
      element.classList.add('tile-merged');
    }
  });
}

// 진행 중인 애니메이션을 끝 상태로 바로 넘긴다.
function finishAnimations() {
  if (slideTimer !== null) settleTiles();
  tileElements.forEach((element) => element.classList.remove('tile-new', 'tile-merged'));
  tilesElement.classList.add('no-transition');
  tilesElement.getBoundingClientRect(); // 끝 위치를 확정한 뒤 전환을 다시 켠다
  tilesElement.classList.remove('no-transition');
}

function slideTiles(slides) {
  for (const { id, to, removed } of slides) {
    const element = tileElements.get(id);
    setTilePosition(element, to);
    if (removed) {
      tileElements.delete(id);
      leavingElements.push(element);
    }
  }
  if (reducedMotion.matches) settleTiles();
  else slideTimer = setTimeout(settleTiles, SLIDE_MS);
}

function resetTiles() {
  clearTimeout(slideTimer);
  slideTimer = null;
  leavingElements = [];
  tileElements.clear();
  tilesElement.replaceChildren();
  settleTiles();
}

/* ---------- 점수와 안내 ---------- */

function describeBoard() {
  const rows = [0, 1, 2, 3].map((row) => {
    const values = game.cells.slice(row * 4, row * 4 + 4);
    return `${row + 1}행: ${values.map((tile) => (tile ? tile.value : '빈칸')).join(', ')}`;
  });
  return `2048 보드. ${rows.join('. ')}`;
}

function renderInfo() {
  scoreElement.textContent = game.score;
  bestElement.textContent = best;
  boardElement.setAttribute('aria-label', describeBoard());
}

function getStatus() {
  if (hasWon(game.cells) && !game.keepPlaying) return 'won';
  return canMove(game.cells) ? 'playing' : 'over';
}

// 상태에 맞게 안내를 열거나 닫고, 알림 영역에 읽어 줄 문장을 넣는다.
function renderStatus(message) {
  const status = getStatus();
  const wasOpen = !overlayElement.hidden;
  let notice = '';

  if (status === 'playing') {
    overlayElement.hidden = true;
    if (wasOpen) boardElement.focus({ preventScroll: true });
  } else {
    const won = status === 'won';
    overlayTitle.textContent = won ? '2048 완성!' : '게임 오버';
    overlayText.textContent = won
      ? '계속해서 더 큰 숫자에 도전할 수 있어요.'
      : `더 움직일 수 없어요. 점수는 ${game.score}점입니다.`;
    notice = `${overlayTitle.textContent} ${overlayText.textContent}`;
    continueButton.hidden = !won;
    overlayElement.hidden = false;
    (won ? continueButton : overlayNewGameButton).focus({ preventScroll: true });
  }

  liveElement.textContent = `${message} ${notice}`.trim();
}

/* ---------- 게임 진행 ---------- */

function startNewGame() {
  game = { cells: createCells(), score: 0, keepPlaying: false };
  saveGame();
  resetTiles();
  renderInfo();
  renderStatus('새 게임을 시작했습니다.');
}

function continueGame() {
  game = { ...game, keepPlaying: true };
  saveGame();
  renderStatus('게임을 계속합니다.');
}

function play(direction) {
  if (getStatus() !== 'playing') return;
  const result = move(game.cells, direction);
  if (!result.moved) return;

  finishAnimations();
  game = {
    ...game,
    cells: addRandomTile(result.cells),
    score: game.score + result.gained,
  };
  best = Math.max(best, game.score);
  saveGame();

  slideTiles(result.slides);
  renderInfo();
  const gainedText = result.gained > 0 ? `${result.gained}점을 얻었습니다.` : '이동했습니다.';
  renderStatus(`${gainedText} 현재 점수 ${game.score}점.`);
}

/* ---------- 입력 ---------- */

function handleKeydown(event) {
  const direction = KEY_DIRECTIONS[event.key];
  if (!direction || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
  if (!overlayElement.hidden) return;
  event.preventDefault();
  play(direction);
}

let swipe = null; // { pointerId, x, y }

function handlePointerDown(event) {
  if (!event.isPrimary || event.button !== 0) return;
  swipe = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  boardElement.setPointerCapture(event.pointerId);
}

function handlePointerMove(event) {
  if (!swipe || event.pointerId !== swipe.pointerId) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_DISTANCE) return;

  swipe = null; // 한 번 밀 때 한 번만 이동한다
  if (Math.abs(dx) > Math.abs(dy)) play(dx > 0 ? 'right' : 'left');
  else play(dy > 0 ? 'down' : 'up');
}

function handlePointerEnd(event) {
  if (event.type === 'pointerup') handlePointerMove(event);
  if (swipe?.pointerId === event.pointerId) swipe = null;
}

/* ---------- 시작 ---------- */

function init() {
  document.addEventListener('keydown', handleKeydown);
  boardElement.addEventListener('pointerdown', handlePointerDown);
  boardElement.addEventListener('pointermove', handlePointerMove);
  boardElement.addEventListener('pointerup', handlePointerEnd);
  boardElement.addEventListener('pointercancel', handlePointerEnd);
  document.getElementById('new-game').addEventListener('click', startNewGame);
  overlayNewGameButton.addEventListener('click', startNewGame);
  continueButton.addEventListener('click', continueGame);

  best = loadBest();
  game = parseSaved(readStorage(STATE_KEY));
  if (!game) {
    startNewGame();
    return;
  }
  best = Math.max(best, game.score);
  resetTiles();
  renderInfo();
  renderStatus('');
}

init();
