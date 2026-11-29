/**
 * Canvas relationship graph: force layout, pan, zoom, node drag, persistence.
 * DOM-light: it only touches the canvas it is given, so it stays testable.
 */

export const POS_KEY = 'muse-loom/pwa/positions';
export const VIEW_KEY = 'muse-loom/pwa/view';

export function loadPositions(storage) {
  try {
    const raw = storage.getItem(POS_KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch (error) {
    return {};
  }
}

export function savePositions(storage, positions, width, height) {
  try {
    const out = {};
    for (const [id, point] of positions) {
      out[id] = { x: point.x / Math.max(1, width), y: point.y / Math.max(1, height) };
    }
    storage.setItem(POS_KEY, JSON.stringify(out));
  } catch (error) {
    // positions stay in memory
  }
}

export function loadView(storage) {
  try {
    const raw = storage.getItem(VIEW_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed.k === 'number') {
      return { x: Number(parsed.x) || 0, y: Number(parsed.y) || 0, k: clamp(parsed.k, 0.25, 3) };
    }
  } catch (error) {
    // ignore
  }
  return { x: 0, y: 0, k: 1 };
}

export function saveView(storage, view) {
  try {
    storage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch (error) {
    // ignore
  }
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** One force-layout tick, exported for tests. Mutates positions in place. */
export function layoutStep(positions, edges, bounds, options = {}) {
  const repulsion = options.repulsion || 2600;
  const springLength = options.springLength || 120;
  const spring = options.spring || 0.012;
  const gravity = options.gravity || 0.008;
  const damping = options.damping || 0.82;
  const centerX = (bounds.width / 2 - bounds.view.x) / bounds.view.k;
  const centerY = (bounds.height / 2 - bounds.view.y) / bounds.view.k;
  const list = Array.from(positions.entries());
  for (let i = 0; i < list.length; i += 1) {
    const [, a] = list[i];
    for (let j = i + 1; j < list.length; j += 1) {
      const [, b] = list[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let distance2 = dx * dx + dy * dy;
      if (distance2 < 1) {
        distance2 = 1;
        dx = i - j || 1;
        dy = 1;
      }
      const force = repulsion / distance2;
      const distance = Math.sqrt(distance2);
      dx /= distance;
      dy /= distance;
      a.vx += dx * force;
      a.vy += dy * force;
      b.vx -= dx * force;
      b.vy -= dy * force;
    }
  }
  for (const edge of edges) {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const force = (distance - springLength) * spring;
    const fx = (dx / distance) * force;
    const fy = (dy / distance) * force;
    a.vx += fx;
    a.vy += fy;
    b.vx -= fx;
    b.vy -= fy;
  }
  let energy = 0;
  for (const point of positions.values()) {
    point.vx += (centerX - point.x) * gravity;
    point.vy += (centerY - point.y) * gravity;
    point.vx *= damping;
    point.vy *= damping;
    point.x += clamp(point.vx, -8, 8);
    point.y += clamp(point.vy, -8, 8);
    energy += Math.abs(point.vx) + Math.abs(point.vy);
  }
  return energy;
}

export function createGraph({ canvas, nodes, edges, view, positions, onOpen, onPersist, onViewPersist }) {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const state = {
    nodes: nodes || [],
    edges: edges || [],
    points: positions || new Map(),
    view: view || { x: 0, y: 0, k: 1 },
    width: 1,
    height: 1,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    raf: 0,
    idle: true,
    drag: null,
    pan: null,
    pinch: null,
    pointers: new Map(),
    snap: false,
    grid: 24,
    moved: false,
  };

  const colors = {
    text: '#e9e5dd',
    muted: '#9aa0aa',
    edge: 'rgba(140,150,165,0.45)',
    accent: '#d9a05a',
  };

  function readTheme() {
    const computed = getComputedStyle(document.body);
    const dark = getComputedStyle(document.documentElement).colorScheme !== 'light';
    colors.text = computed.color || colors.text;
    colors.muted = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || colors.muted;
    colors.edge = dark ? 'rgba(160,168,180,0.42)' : 'rgba(90,96,110,0.38)';
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    state.width = Math.max(1, Math.floor(rect.width));
    state.height = Math.max(1, Math.floor(rect.height));
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    draw();
  }

  function ensurePoints() {
    const points = state.points;
    state.nodes.forEach((node, index) => {
      if (!points.has(node.id)) {
        const stored = node.stored;
        if (stored && typeof stored.x === 'number') {
          points.set(node.id, {
            x: stored.x * state.width,
            y: stored.y * state.height,
            vx: 0,
            vy: 0,
          });
        } else {
          const angle = (Math.PI * 2 * index) / Math.max(1, state.nodes.length);
          const radius = Math.min(state.width, state.height) * 0.26 + (index % 3) * 12;
          points.set(node.id, {
            x: state.width / 2 + Math.cos(angle) * radius,
            y: state.height / 2 + Math.sin(angle) * radius,
            vx: 0,
            vy: 0,
          });
        }
      }
    });
    for (const id of Array.from(points.keys())) {
      if (!state.nodes.some((node) => node.id === id)) points.delete(id);
    }
  }

  function persist() {
    if (onPersist) onPersist(state.points, state.width, state.height);
  }

  function persistView() {
    if (onViewPersist) onViewPersist(state.view);
  }

  function toWorld(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - state.view.x) / state.view.k,
      y: (event.clientY - rect.top - state.view.y) / state.view.k,
      sx: event.clientX - rect.left,
      sy: event.clientY - rect.top,
    };
  }

  function hit(event) {
    const point = toWorld(event);
    const tolerance = 24 / state.view.k;
    let best = null;
    let bestDistance = tolerance;
    for (const node of state.nodes) {
      const position = state.points.get(node.id);
      if (!position) continue;
      const distance = Math.hypot(position.x - point.x, position.y - point.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    }
    return best;
  }

  function radiusOf(node) {
    return node.radius || 18;
  }

  function draw() {
    if (!context) return;
    context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    context.clearRect(0, 0, state.width, state.height);
    if (state.snap && state.drag) {
      context.save();
      context.strokeStyle = colors.muted;
      context.globalAlpha = 0.12;
      context.lineWidth = 1;
      const step = state.grid * state.view.k;
      for (let x = ((state.view.x % step) + step) % step; x < state.width; x += step) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, state.height);
        context.stroke();
      }
      for (let y = ((state.view.y % step) + step) % step; y < state.height; y += step) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(state.width, y);
        context.stroke();
      }
      context.restore();
    }
    context.save();
    context.translate(state.view.x, state.view.y);
    context.scale(state.view.k, state.view.k);
    context.strokeStyle = colors.edge;
    context.lineWidth = 1 / state.view.k;
    for (const edge of state.edges) {
      const a = state.points.get(edge.from);
      const b = state.points.get(edge.to);
      if (!a || !b) continue;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
      if (edge.kind && state.view.k >= 0.75 && state.edges.length <= 40) {
        context.fillStyle = colors.muted;
        context.font = 10 / state.view.k + 'px system-ui, sans-serif';
        context.textAlign = 'center';
        context.fillText(edge.kind, (a.x + b.x) / 2, (a.y + b.y) / 2 - 4 / state.view.k);
      }
    }
    for (const node of state.nodes) {
      const position = state.points.get(node.id);
      if (!position) continue;
      const radius = radiusOf(node);
      context.beginPath();
      context.arc(position.x, position.y, radius, 0, Math.PI * 2);
      context.fillStyle = node.color || '#8b93a1';
      context.globalAlpha = node.loose ? 0.45 : 0.92;
      context.fill();
      context.globalAlpha = 1;
      context.lineWidth = 1.5 / state.view.k;
      context.strokeStyle = node.color || '#8b93a1';
      context.stroke();
      context.fillStyle = colors.text;
      context.font = 11 / state.view.k + 'px system-ui, sans-serif';
      context.textAlign = 'center';
      context.fillText(node.name, position.x, position.y + radius + 13 / state.view.k);
    }
    context.restore();
  }

  function step() {
    const energy = layoutStep(state.points, state.edges, {
      width: state.width,
      height: state.height,
      view: state.view,
    });
    draw();
    if (energy > 0.4) {
      state.raf = requestAnimationFrame(step);
    } else {
      state.idle = true;
      persist();
    }
  }

  function start() {
    if (!state.idle) return;
    state.idle = false;
    state.raf = requestAnimationFrame(step);
  }

  function onPointerDown(event) {
    const point = toWorld(event);
    state.pointers.set(event.pointerId, point);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // ignore
    }
    if (state.pointers.size >= 2) {
      const points = Array.from(state.pointers.values()).slice(0, 2);
      state.drag = null;
      state.pan = null;
      state.pinch = {
        dist: Math.max(1, Math.hypot(points[0].sx - points[1].sx, points[0].sy - points[1].sy)),
        mx: (points[0].sx + points[1].sx) / 2,
        my: (points[0].sy + points[1].sy) / 2,
        k: state.view.k,
        x: state.view.x,
        y: state.view.y,
      };
      return;
    }
    state.moved = false;
    const node = hit(event);
    if (node) {
      const position = state.points.get(node.id);
      state.drag = { id: node.id, dx: position.x - point.x, dy: position.y - point.y };
    } else {
      state.pan = { sx: point.sx, sy: point.sy, vx: state.view.x, vy: state.view.y };
    }
  }

  function onPointerMove(event) {
    if (state.pointers.has(event.pointerId)) state.pointers.set(event.pointerId, toWorld(event));
    if (state.pinch && state.pointers.size >= 2) {
      const points = Array.from(state.pointers.values()).slice(0, 2);
      const distance = Math.max(1, Math.hypot(points[0].sx - points[1].sx, points[0].sy - points[1].sy));
      const mx = (points[0].sx + points[1].sx) / 2;
      const my = (points[0].sy + points[1].sy) / 2;
      const k = clamp(state.pinch.k * (distance / state.pinch.dist), 0.25, 3);
      state.view.k = k;
      state.view.x = mx - ((state.pinch.mx - state.pinch.x) / state.pinch.k) * k;
      state.view.y = my - ((state.pinch.my - state.pinch.y) / state.pinch.k) * k;
      state.moved = true;
      draw();
      return;
    }
    const point = toWorld(event);
    if (state.drag) {
      const position = state.points.get(state.drag.id);
      if (!position) return;
      position.x = point.x + state.drag.dx;
      position.y = point.y + state.drag.dy;
      position.vx = 0;
      position.vy = 0;
      state.moved = true;
      draw();
      return;
    }
    if (state.pan) {
      state.view.x = state.pan.vx + (point.sx - state.pan.sx);
      state.view.y = state.pan.vy + (point.sy - state.pan.sy);
      state.moved = true;
      draw();
    }
  }

  function onPointerUp(event) {
    state.pointers.delete(event.pointerId);
    if (state.pointers.size < 2 && state.pinch) {
      state.pinch = null;
      persistView();
    }
    if (state.drag) {
      const position = state.points.get(state.drag.id);
      if (position && state.snap) {
        position.x = Math.round(position.x / state.grid) * state.grid;
        position.y = Math.round(position.y / state.grid) * state.grid;
      }
      state.drag = null;
      persist();
      draw();
    }
    if (state.pan) {
      state.pan = null;
      persistView();
    }
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch (error) {
      // ignore
    }
  }

  function onClick(event) {
    if (state.moved) {
      state.moved = false;
      return;
    }
    const node = hit(event);
    if (node && onOpen) onOpen(node.id);
  }

  function onWheel(event) {
    event.preventDefault();
    const point = toWorld(event);
    const k = clamp(state.view.k * Math.exp(-event.deltaY * 0.0015), 0.25, 3);
    const ratio = k / state.view.k;
    state.view.x = point.sx - (point.sx - state.view.x) * ratio;
    state.view.y = point.sy - (point.sy - state.view.y) * ratio;
    state.view.k = k;
    draw();
    persistView();
  }

  function fit() {
    if (!state.points.size) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of state.points.values()) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    const padding = 70;
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    const k = clamp(Math.min((state.width - padding * 2) / width, (state.height - padding * 2) / height), 0.25, 2);
    state.view.k = k;
    state.view.x = state.width / 2 - ((minX + maxX) / 2) * k;
    state.view.y = state.height / 2 - ((minY + maxY) / 2) * k;
    draw();
    persistView();
  }

  function zoomBy(factor) {
    const k = clamp(state.view.k * factor, 0.25, 3);
    const ratio = k / state.view.k;
    const cx = state.width / 2;
    const cy = state.height / 2;
    state.view.x = cx - (cx - state.view.x) * ratio;
    state.view.y = cy - (cy - state.view.y) * ratio;
    state.view.k = k;
    draw();
    persistView();
  }

  function resetLayout() {
    state.points.clear();
    persist();
    ensurePoints();
    start();
    draw();
  }

  const observer = new ResizeObserver(() => resize());
  observer.observe(canvas);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  readTheme();
  resize();
  ensurePoints();
  start();

  return {
    fit,
    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(0.8),
    resetLayout,
    setSnap(value) {
      state.snap = Boolean(value);
      draw();
    },
    destroy() {
      cancelAnimationFrame(state.raf);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('wheel', onWheel);
    },
    debug() {
      return {
        width: state.width,
        height: state.height,
        view: Object.assign({}, state.view),
        nodes: state.nodes.map((node) => {
          const position = state.points.get(node.id);
          return {
            id: node.id,
            name: node.name,
            x: position ? position.x : 0,
            y: position ? position.y : 0,
            sx: position ? position.x * state.view.k + state.view.x : 0,
            sy: position ? position.y * state.view.k + state.view.y : 0,
          };
        }),
      };
    },
  };
}
