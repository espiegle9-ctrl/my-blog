// 입력, 렌더링, 저장, 내려받기를 담당한다. 그림 데이터 처리는 pixels.js에 있다.

import {
  PALETTE, SIZE, commit, createCells, createHistory, paintLine, parseSaved, redo, serialize,
  toRgba, undo,
} from './pixels.js';

const STATE_KEY = 'pixel-art:state';
const PNG_SCALE = 32; // 도트 하나가 32×32픽셀, 전체 512×512
const REVOKE_DELAY_MS = 10000;
const KEY_STEPS = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const gridElement = document.getElementById('grid');
const canvasElement = document.getElementById('canvas');
const cursorElement = document.getElementById('cursor');
const paletteElement = document.getElementById('palette');
const penButton = document.getElementById('pen');
const eraserButton = document.getElementById('eraser');
const undoButton = document.getElementById('undo');
const redoButton = document.getElementById('redo');
const messageElement = document.getElementById('message');
const storageWarningElement = document.getElementById('storage-warning');
const liveElement = document.getElementById('live');

let history = createHistory(createCells());
let stroke = null; // 긋는 중인 획 { pointerId, last, value, cells }
let tool = 'pen';
let color = 0;
let cursor = { x: 0, y: 0 };

/* ---------- 저장 ---------- */

function loadCells() {
  try {
    return parseSaved(localStorage.getItem(STATE_KEY));
  } catch {
    return null;
  }
}

function saveCells() {
  try {
    localStorage.setItem(STATE_KEY, serialize(history.present));
    storageWarningElement.textContent = '';
  } catch {
    storageWarningElement.textContent = '자동 저장이 안 되고 있어요. 닫기 전에 PNG로 저장하세요.';
  }
}

/* ---------- 렌더링 ---------- */

function drawCells(canvas, cells, scale) {
  const width = SIZE * scale;
  canvas.getContext('2d').putImageData(new ImageData(toRgba(cells, scale), width, width), 0, 0);
}

function renderCells() {
  drawCells(canvasElement, stroke ? stroke.cells : history.present, 1);
}

function renderTool() {
  penButton.setAttribute('aria-pressed', String(tool === 'pen'));
  eraserButton.setAttribute('aria-pressed', String(tool === 'eraser'));
}

function renderHistoryButtons() {
  const focused = document.activeElement;
  undoButton.disabled = history.past.length === 0;
  redoButton.disabled = history.future.length === 0;
  // 누른 버튼이 비활성화되면 키보드 포커스를 잃지 않도록 짝 버튼으로 옮긴다
  if (focused === undoButton && undoButton.disabled) redoButton.focus();
  if (focused === redoButton && redoButton.disabled) undoButton.focus();
}

function renderCursor(visible) {
  cursorElement.hidden = !visible;
  cursorElement.style.setProperty('--x', cursor.x);
  cursorElement.style.setProperty('--y', cursor.y);
}

function announceCursor() {
  const value = history.present[cursor.y * SIZE + cursor.x];
  const name = value === null ? '빈칸' : PALETTE[value].name;
  liveElement.textContent = `${cursor.y + 1}행 ${cursor.x + 1}열, ${name}`;
}

function showMessage(text) {
  messageElement.textContent = text;
}

function createSwatch({ name, color: swatchColor, check }, index) {
  const label = document.createElement('label');
  label.className = 'swatch';
  label.title = name;

  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'color';
  input.className = 'swatch-input';
  input.value = index;
  input.checked = index === color;
  input.autocomplete = 'off'; // 새로고침 때 브라우저가 이전 선택을 되살리지 않게 한다
  input.setAttribute('aria-label', name);

  const sample = document.createElement('span');
  sample.className = 'swatch-color';
  sample.dataset.check = check;
  sample.style.setProperty('--swatch-color', swatchColor);

  label.append(input, sample);
  return label;
}

/* ---------- 편집 ---------- */

// 기록이 실제로 바뀌었을 때만 화면을 고치고 저장한다.
function updateHistory(next) {
  if (next === history) return false;
  history = next;
  showMessage('');
  renderCells();
  renderHistoryButtons();
  saveCells();
  return true;
}

function getPaintValue() {
  return tool === 'pen' ? color : null;
}

function selectTool(next) {
  if (stroke) return;
  tool = next;
  renderTool();
}

function handlePaletteClick(event) {
  if (stroke) {
    event.preventDefault(); // 라디오 선택도 이전 상태로 되돌린다
    return;
  }
  // 이미 선택된 색을 눌러도 펜으로 바뀌도록 change가 아닌 click에서 처리한다
  if (!event.target.matches('.swatch-input')) return;
  color = Number(event.target.value);
  selectTool('pen');
}

// 이미 선택된 라디오에서 Space를 누르면 click이 발생하지 않아 따로 처리한다.
function handlePaletteKeydown(event) {
  if (event.key === ' ') selectTool('pen');
}

function undoStep() {
  if (!stroke) updateHistory(undo(history));
}

function redoStep() {
  if (!stroke) updateHistory(redo(history));
}

function clearAll() {
  if (stroke) return;
  if (updateHistory(commit(history, createCells()))) {
    showMessage('모두 지웠어요. 되돌리기로 복구할 수 있어요.');
  }
}

/* ---------- PNG 저장 ---------- */

function createFileName(date) {
  const pad = (number) => String(number).padStart(2, '0');
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `pixel-art-${day}-${time}.png`;
}

function createPngBlob(cells) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE * PNG_SCALE;
    canvas.height = SIZE * PNG_SCALE;
    drawCells(canvas, cells, PNG_SCALE);
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG 변환 실패'));
    }, 'image/png');
  });
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

async function savePng() {
  if (stroke) return;
  if (history.present.every((value) => value === null)) {
    showMessage('먼저 그림을 그려 주세요.');
    return;
  }
  try {
    downloadBlob(await createPngBlob(history.present), createFileName(new Date()));
    showMessage('PNG 내려받기를 시작했어요.');
  } catch {
    showMessage('PNG를 만들지 못했어요. 다시 시도해 주세요.');
  }
}

/* ---------- 포인터 입력 ---------- */

// 격자 밖이면 0~15를 벗어난 좌표가 나오며, 그 칸은 paintLine이 건너뛴다.
function getPointerCell(event) {
  const rect = canvasElement.getBoundingClientRect();
  return {
    x: Math.floor(((event.clientX - rect.left) / rect.width) * SIZE),
    y: Math.floor(((event.clientY - rect.top) / rect.height) * SIZE),
  };
}

function extendStroke(event) {
  const cell = getPointerCell(event);
  stroke.cells = paintLine(stroke.cells, stroke.last, cell, stroke.value);
  stroke.last = cell;
}

function finishStroke() {
  if (!stroke) return;
  const { cells } = stroke;
  stroke = null;
  updateHistory(commit(history, cells));
}

function handlePointerDown(event) {
  if (stroke || !event.isPrimary || event.button !== 0) return;
  stroke = {
    pointerId: event.pointerId,
    last: getPointerCell(event),
    value: getPaintValue(),
    cells: history.present,
  };
  extendStroke(event);
  renderCells();
  renderCursor(false);
  gridElement.setPointerCapture(event.pointerId);
}

function handlePointerMove(event) {
  if (event.pointerId !== stroke?.pointerId) return;
  // 브라우저가 한 이벤트로 묶은 중간 위치까지 따라가 빠른 곡선도 지나간 대로 칠한다
  const moves = event.getCoalescedEvents?.() ?? [];
  (moves.length > 0 ? moves : [event]).forEach(extendStroke);
  renderCells();
  // 다른 버튼을 누른 채 왼쪽 버튼을 떼면 pointerup 없이 move만 온다
  if ((event.buttons & 1) === 0) finishStroke();
}

function handlePointerUp(event) {
  if (event.pointerId !== stroke?.pointerId) return;
  extendStroke(event);
  finishStroke();
}

// 취소되면 좌표를 믿을 수 없으므로 그때까지의 획만 확정한다.
function handlePointerLost(event) {
  if (event.pointerId === stroke?.pointerId) finishStroke();
}

/* ---------- 키보드 입력 ---------- */

function paintFromCursor(to) {
  updateHistory(commit(history, paintLine(history.present, cursor, to, getPaintValue())));
}

function clampToGrid(value) {
  return Math.min(Math.max(value, 0), SIZE - 1);
}

function handleGridKeydown(event) {
  const step = KEY_STEPS[event.key];
  const isPaintKey = event.key === ' ' || event.key === 'Enter';
  if ((!step && !isPaintKey) || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  if (stroke) return;

  if (step) {
    const next = { x: clampToGrid(cursor.x + step.x), y: clampToGrid(cursor.y + step.y) };
    if (event.shiftKey) paintFromCursor(next);
    cursor = next;
  } else {
    paintFromCursor(cursor);
  }
  renderCursor(true);
  announceCursor();
}

// 한글 입력 상태에서는 key가 'ㅋ'처럼 들어올 수 있어 자판 위치로 대신한다.
function getShortcutLetter(event) {
  return /^[a-z]$/i.test(event.key)
    ? event.key.toLowerCase()
    : event.code.replace('Key', '').toLowerCase();
}

function handleShortcut(event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const letter = getShortcutLetter(event);
  const isUndo = letter === 'z' && !event.shiftKey;
  const isRedo = (letter === 'z' && event.shiftKey)
    || (letter === 'y' && event.ctrlKey && !event.shiftKey);
  if (!isUndo && !isRedo) return;
  event.preventDefault();
  if (isUndo) undoStep();
  else redoStep();
}

/* ---------- 시작 ---------- */

function init() {
  paletteElement.append(...PALETTE.map(createSwatch));
  history = createHistory(loadCells() ?? createCells());
  renderCells();

  gridElement.addEventListener('pointerdown', handlePointerDown);
  gridElement.addEventListener('pointermove', handlePointerMove);
  gridElement.addEventListener('pointerup', handlePointerUp);
  gridElement.addEventListener('pointercancel', handlePointerLost);
  gridElement.addEventListener('lostpointercapture', handlePointerLost);
  // 길게 눌러 그리는 동안 메뉴가 떠서 획이 끊기지 않게 한다
  gridElement.addEventListener('contextmenu', (event) => {
    if (stroke) event.preventDefault();
  });
  window.addEventListener('pagehide', finishStroke);

  gridElement.addEventListener('keydown', handleGridKeydown);
  gridElement.addEventListener('focus', () => renderCursor(gridElement.matches(':focus-visible')));
  gridElement.addEventListener('blur', () => renderCursor(false));
  document.addEventListener('keydown', handleShortcut);

  paletteElement.addEventListener('click', handlePaletteClick);
  paletteElement.addEventListener('keydown', handlePaletteKeydown);
  penButton.addEventListener('click', () => selectTool('pen'));
  eraserButton.addEventListener('click', () => selectTool('eraser'));
  undoButton.addEventListener('click', undoStep);
  redoButton.addEventListener('click', redoStep);
  document.getElementById('clear').addEventListener('click', clearAll);
  document.getElementById('save-png').addEventListener('click', savePng);
}

init();
