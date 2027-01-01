// 2048 게임 규칙. DOM과 localStorage를 쓰지 않는 순수 함수만 둔다.
// cells: 길이 16의 배열(왼쪽 위부터 행 순서). 각 칸은 null 또는 { id, value }.

const SIZE = 4;
const CELL_COUNT = SIZE * SIZE;
const WIN_VALUE = 2048;
const MAX_VALUE = 131072;
const SAVE_VERSION = 1;

// 이동 방향 쪽 칸부터 나열한 네 줄의 칸 번호
function getLines(direction) {
  const horizontal = direction === 'left' || direction === 'right';
  const reversed = direction === 'right' || direction === 'down';

  return Array.from({ length: SIZE }, (_, line) => {
    const indexes = Array.from({ length: SIZE }, (_, step) => (
      horizontal ? line * SIZE + step : step * SIZE + line
    ));
    return reversed ? indexes.reverse() : indexes;
  });
}

// slides: [{ id, to, removed }]. removed면 to 칸의 타일에 합쳐져 사라진다.
// 합쳐진 타일은 이동 방향 쪽 타일의 id를 이어받는다.
export function move(cells, direction) {
  const next = Array(CELL_COUNT).fill(null);
  const slides = [];
  let gained = 0;
  let moved = false;

  for (const line of getLines(direction)) {
    let filled = 0;
    let canMerge = false;

    for (const from of line) {
      const tile = cells[from];
      if (!tile) continue;

      const last = line[filled - 1];
      const merges = canMerge && next[last].value === tile.value;
      const to = merges ? last : line[filled];

      if (merges) {
        const value = tile.value * 2;
        next[to] = { id: next[to].id, value };
        gained += value;
      } else {
        next[to] = tile;
        filled += 1;
      }

      canMerge = !merges;
      moved = moved || to !== from;
      slides.push({ id: tile.id, to, removed: merges });
    }
  }

  return { cells: next, gained, moved, slides };
}

// rng는 빈칸 선택, 값 선택 순서로 한 번씩 호출한다.
export function addRandomTile(cells, rng = Math.random) {
  const empty = [];
  let maxId = 0;
  cells.forEach((tile, index) => {
    if (tile) maxId = Math.max(maxId, tile.id);
    else empty.push(index);
  });

  const next = [...cells];
  if (empty.length === 0) return next;

  const index = empty[Math.floor(rng() * empty.length)];
  const value = rng() < 0.9 ? 2 : 4;
  next[index] = { id: maxId + 1, value };
  return next;
}

export function createCells(rng = Math.random) {
  return addRandomTile(addRandomTile(Array(CELL_COUNT).fill(null), rng), rng);
}

export function canMove(cells) {
  return ['left', 'right', 'up', 'down'].some((direction) => move(cells, direction).moved);
}

export function hasWon(cells) {
  return cells.some((tile) => tile !== null && tile.value >= WIN_VALUE);
}

// game: { cells, score, keepPlaying }
export function serialize({ cells, score, keepPlaying }) {
  return JSON.stringify({
    version: SAVE_VERSION,
    cells: cells.map((tile) => (tile ? tile.value : 0)),
    score,
    keepPlaying,
  });
}

function isTileValue(value) {
  return Number.isInteger(value) && value >= 2 && value <= MAX_VALUE && (value & (value - 1)) === 0;
}

function isValidSave(data) {
  return data !== null
    && typeof data === 'object'
    && data.version === SAVE_VERSION
    && Array.isArray(data.cells)
    && data.cells.length === CELL_COUNT
    && data.cells.every((value) => value === 0 || isTileValue(value))
    && data.cells.some((value) => value !== 0)
    && Number.isSafeInteger(data.score)
    && data.score >= 0
    && typeof data.keepPlaying === 'boolean';
}

export function parseSaved(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isValidSave(data)) return null;

  return {
    cells: data.cells.map((value, index) => (value ? { id: index + 1, value } : null)),
    score: data.score,
    keepPlaying: data.keepPlaying,
  };
}
