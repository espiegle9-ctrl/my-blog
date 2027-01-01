// 팔레트와 그림 데이터를 다루는 순수 함수 모음. DOM과 localStorage를 쓰지 않는다.
// cells는 길이 256의 배열(왼쪽 위부터 행 순서)이며, 각 칸은 팔레트 번호 또는 투명(null)이다.

export const SIZE = 16;
const CELL_COUNT = SIZE * SIZE;
const HISTORY_LIMIT = 100;
const SAVE_VERSION = 1;

// 번호가 저장 데이터에 쓰이므로 순서를 바꾸지 않는다.
// check는 견본 위에서 3:1 이상으로 보이는 체크 표시의 밝기다.
export const PALETTE = [
  { name: '검정', color: '#1f2328', check: 'light' },
  { name: '회색', color: '#8b949e', check: 'dark' },
  { name: '흰색', color: '#ffffff', check: 'dark' },
  { name: '갈색', color: '#8a5a33', check: 'light' },
  { name: '살구', color: '#f6c9a0', check: 'dark' },
  { name: '빨강', color: '#d93a3a', check: 'light' },
  { name: '주황', color: '#f08a24', check: 'dark' },
  { name: '노랑', color: '#f7d038', check: 'dark' },
  { name: '연두', color: '#9bd14b', check: 'dark' },
  { name: '초록', color: '#2e8b57', check: 'light' },
  { name: '하늘', color: '#6ec1f0', check: 'dark' },
  { name: '파랑', color: '#2566b5', check: 'light' },
  { name: '보라', color: '#7a4fbf', check: 'light' },
  { name: '분홍', color: '#f28ab2', check: 'dark' },
];

const PALETTE_RGB = PALETTE.map(({ color }) => (
  [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16))
));

export function createCells() {
  return Array(CELL_COUNT).fill(null);
}

/* ---------- 그리기 ---------- */

// 두 칸을 잇는 직선을 칠한다(브레젠험). 격자 밖의 칸은 건너뛴다.
export function paintLine(cells, from, to, value) {
  const next = [...cells];
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const stepX = Math.sign(to.x - from.x);
  const stepY = Math.sign(to.y - from.y);
  let { x, y } = from;
  let error = dx - dy;

  for (let remaining = Math.max(dx, dy); remaining >= 0; remaining -= 1) {
    if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) next[y * SIZE + x] = value;
    const doubled = error * 2;
    if (doubled > -dy) {
      error -= dy;
      x += stepX;
    }
    if (doubled < dx) {
      error += dx;
      y += stepY;
    }
  }
  return next;
}

/* ---------- 되돌리기 기록 ---------- */

export function createHistory(cells) {
  return { past: [], present: cells, future: [] };
}

// 내용이 같으면 기록하지 않고 받은 history를 그대로 돌려준다.
export function commit(history, cells) {
  if (cells.every((value, index) => value === history.present[index])) return history;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: cells,
    future: [],
  };
}

export function undo(history) {
  if (history.past.length === 0) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past.at(-1),
    future: [history.present, ...history.future],
  };
}

export function redo(history) {
  if (history.future.length === 0) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}

/* ---------- 변환 ---------- */

// 한 칸을 scale×scale 픽셀로 키운 RGBA 데이터. 빈칸은 모두 0(투명)으로 둔다.
export function toRgba(cells, scale) {
  const width = SIZE * scale;
  const data = new Uint8ClampedArray(width * width * 4);

  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = cells[Math.floor(y / scale) * SIZE + Math.floor(x / scale)];
      if (value !== null) data.set([...PALETTE_RGB[value], 255], (y * width + x) * 4);
    }
  }
  return data;
}

export function serialize(cells) {
  return JSON.stringify({ version: SAVE_VERSION, cells });
}

function isCellValue(value) {
  return value === null || (Number.isInteger(value) && value >= 0 && value < PALETTE.length);
}

// 저장된 문자열을 검사해 cells를 돌려준다. 하나라도 어긋나면 null이다.
export function parseSaved(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (data?.version !== SAVE_VERSION || !Array.isArray(data.cells)) return null;
  if (data.cells.length !== CELL_COUNT || !data.cells.every(isCellValue)) return null;
  return data.cells;
}
