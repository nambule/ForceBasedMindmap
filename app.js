const canvas = document.querySelector("#graphCanvas");
const ctx = canvas.getContext("2d");
const ideaForm = document.querySelector("#ideaForm");
const ideaInput = document.querySelector("#ideaInput");
const linkForm = document.querySelector("#linkForm");
const sourceSelect = document.querySelector("#sourceSelect");
const targetSelect = document.querySelector("#targetSelect");
const searchInput = document.querySelector("#searchInput");
const detailsPanel = document.querySelector("#detailsPanel");
const ideaList = document.querySelector("#ideaList");
const nodeCount = document.querySelector("#nodeCount");
const linkCount = document.querySelector("#linkCount");
const linkModeBtn = document.querySelector("#linkModeBtn");
const fitViewBtn = document.querySelector("#fitViewBtn");
const togglePhysicsBtn = document.querySelector("#togglePhysicsBtn");
const clearBtn = document.querySelector("#clearBtn");
const seedBtn = document.querySelector("#seedBtn");
const canvasHint = document.querySelector("#canvasHint");

const palette = ["#0b7a75", "#3267c8", "#d94862", "#d69e2e", "#6f5bb8", "#27845e"];
const storageKey = "forceboard-state-v1";
const state = {
  nodes: [],
  links: [],
  selectedId: null,
  hoveredId: null,
  draggingId: null,
  dragOffset: { x: 0, y: 0 },
  pan: { x: 0, y: 0 },
  scale: 1,
  isPanning: false,
  lastPointer: { x: 0, y: 0 },
  pointerWorld: null,
  physics: true,
  linkMode: false,
  linkSourceId: null,
  query: "",
};

let width = 0;
let height = 0;
let rafId = 0;
let saveTimer = 0;

function createNode(label, x = 0, y = 0) {
  const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
  const index = state.nodes.length;
  return {
    id,
    label: label.trim(),
    x,
    y,
    vx: 0,
    vy: 0,
    radius: 34,
    color: palette[index % palette.length],
    fixed: false,
  };
}

function loadState() {
  const saved = localStorage.getItem(storageKey);
  if (!saved) {
    seedDemo();
    return;
  }

  try {
    const parsed = JSON.parse(saved);
    state.nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
    state.links = Array.isArray(parsed.links) ? parsed.links : [];
    state.selectedId = parsed.selectedId || state.nodes[0]?.id || null;
    state.pan = parsed.pan || { x: 0, y: 0 };
    state.scale = parsed.scale || 1;
  } catch {
    seedDemo();
  }
}

function saveState() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    localStorage.setItem(storageKey, JSON.stringify({
      nodes: state.nodes,
      links: state.links,
      selectedId: state.selectedId,
      pan: state.pan,
      scale: state.scale,
    }));
  }, 120);
}

function seedDemo() {
  state.nodes = [];
  state.links = [];
  const labels = ["Vision", "Clients", "Prototype", "Budget", "Risques", "Prochain sprint"];
  const positions = [
    [-160, -50],
    [10, -120],
    [155, -30],
    [-55, 90],
    [155, 105],
    [-210, 120],
  ];
  labels.forEach((label, index) => state.nodes.push(createNode(label, positions[index][0], positions[index][1])));
  addLinkByIndex(0, 1);
  addLinkByIndex(0, 2);
  addLinkByIndex(2, 5);
  addLinkByIndex(1, 4);
  addLinkByIndex(3, 5);
  addLinkByIndex(3, 0);
  state.selectedId = state.nodes[0].id;
  state.linkSourceId = null;
  state.pan = { x: 0, y: 0 };
  state.scale = 1;
  saveState();
  renderControls();
}

function addLinkByIndex(sourceIndex, targetIndex) {
  const source = state.nodes[sourceIndex];
  const target = state.nodes[targetIndex];
  if (source && target) {
    state.links.push({ source: source.id, target: target.id });
  }
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  width = rect.width;
  height = rect.height;
  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function worldToScreen(point) {
  return {
    x: width / 2 + state.pan.x + point.x * state.scale,
    y: height / 2 + state.pan.y + point.y * state.scale,
  };
}

function screenToWorld(point) {
  return {
    x: (point.x - width / 2 - state.pan.x) / state.scale,
    y: (point.y - height / 2 - state.pan.y) / state.scale,
  };
}

function simulationStep() {
  if (!state.physics) return;

  for (let i = 0; i < state.nodes.length; i += 1) {
    const a = state.nodes[i];
    for (let j = i + 1; j < state.nodes.length; j += 1) {
      const b = state.nodes[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = 2600 / (distance * distance);
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      if (!a.fixed && state.draggingId !== a.id) {
        a.vx -= fx;
        a.vy -= fy;
      }
      if (!b.fixed && state.draggingId !== b.id) {
        b.vx += fx;
        b.vy += fy;
      }
    }
  }

  state.links.forEach((link) => {
    const a = findNode(link.source);
    const b = findNode(link.target);
    if (!a || !b) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const desired = 185;
    const force = (distance - desired) * 0.012;
    const fx = (dx / distance) * force;
    const fy = (dy / distance) * force;
    if (!a.fixed && state.draggingId !== a.id) {
      a.vx += fx;
      a.vy += fy;
    }
    if (!b.fixed && state.draggingId !== b.id) {
      b.vx -= fx;
      b.vy -= fy;
    }
  });

  state.nodes.forEach((node) => {
    if (node.fixed || state.draggingId === node.id) return;
    node.vx += -node.x * 0.0008;
    node.vy += -node.y * 0.0008;
    node.vx *= 0.86;
    node.vy *= 0.86;
    node.x += node.vx;
    node.y += node.vy;
  });
}

function draw() {
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2 + state.pan.x, height / 2 + state.pan.y);
  ctx.scale(state.scale, state.scale);

  drawLinks();
  drawLinkDraft();
  drawNodes();

  ctx.restore();
}

function drawLinks() {
  state.links.forEach((link) => {
    const a = findNode(link.source);
    const b = findNode(link.target);
    if (!a || !b) return;
    const isActive = state.selectedId === a.id || state.selectedId === b.id;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = isActive ? 3 : 1.6;
    ctx.strokeStyle = isActive ? "rgba(11, 122, 117, 0.8)" : "rgba(54, 66, 84, 0.24)";
    ctx.stroke();
  });
}

function drawLinkDraft() {
  if (!state.linkMode || !state.linkSourceId || !state.pointerWorld) return;
  const source = findNode(state.linkSourceId);
  if (!source) return;
  ctx.beginPath();
  ctx.moveTo(source.x, source.y);
  ctx.lineTo(state.pointerWorld.x, state.pointerWorld.y);
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "rgba(11, 122, 117, 0.62)";
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawNodes() {
  state.nodes.forEach((node) => {
    const isSelected = state.selectedId === node.id;
    const isHovered = state.hoveredId === node.id;
    const isLinkSource = state.linkSourceId === node.id;
    const radius = node.radius + (isLinkSource ? 9 : isSelected ? 6 : isHovered ? 3 : 0);
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius + 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(23, 32, 42, 0.08)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = node.color;
    ctx.fill();
    ctx.lineWidth = isSelected ? 4 : 2;
    ctx.strokeStyle = isLinkSource ? "#17202a" : isSelected ? "#ffffff" : "rgba(255,255,255,0.78)";
    ctx.stroke();

    const lines = wrapText(node.label, radius * 1.55);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 13px Inter, sans-serif";
    lines.forEach((line, index) => {
      const offset = (index - (lines.length - 1) / 2) * 15;
      ctx.fillText(line, node.x, node.y + offset);
    });

    if (node.fixed) {
      ctx.beginPath();
      ctx.arc(node.x + radius * 0.68, node.y - radius * 0.68, 8, 0, Math.PI * 2);
      ctx.fillStyle = "#17202a";
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "700 10px Inter, sans-serif";
      ctx.fillText("F", node.x + radius * 0.68, node.y - radius * 0.68 + 0.5);
    }
  });
}

function wrapText(text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  });
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function tick() {
  simulationStep();
  draw();
  rafId = requestAnimationFrame(tick);
}

function findNode(id) {
  return state.nodes.find((node) => node.id === id);
}

function linksForNode(id) {
  return state.links.filter((link) => link.source === id || link.target === id);
}

function hitTest(screenPoint) {
  const point = screenToWorld(screenPoint);
  for (let i = state.nodes.length - 1; i >= 0; i -= 1) {
    const node = state.nodes[i];
    if (Math.hypot(point.x - node.x, point.y - node.y) <= node.radius + 10) {
      return node;
    }
  }
  return null;
}

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function addIdea(label) {
  const angle = Math.random() * Math.PI * 2;
  const distance = 120 + Math.random() * 80;
  const node = createNode(label, Math.cos(angle) * distance, Math.sin(angle) * distance);
  state.nodes.push(node);
  if (!state.selectedId) state.selectedId = node.id;
  saveState();
  renderControls();
}

function addLink(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return false;
  const exists = state.links.some((link) => {
    return (link.source === sourceId && link.target === targetId) || (link.source === targetId && link.target === sourceId);
  });
  if (exists) return false;
  state.links.push({ source: sourceId, target: targetId });
  saveState();
  renderControls();
  return true;
}

function setLinkMode(enabled) {
  state.linkMode = enabled;
  state.linkSourceId = enabled ? state.linkSourceId : null;
  state.draggingId = null;
  state.isPanning = false;
  canvas.classList.toggle("linking", enabled);
  canvas.classList.remove("dragging");
  renderLinkMode();
}

function renderLinkMode() {
  linkModeBtn.classList.toggle("is-active", state.linkMode);
  linkModeBtn.setAttribute("aria-pressed", String(state.linkMode));
  if (!state.linkMode) {
    canvasHint.classList.remove("is-visible");
    canvasHint.textContent = "";
    return;
  }

  const source = findNode(state.linkSourceId);
  canvasHint.textContent = source
    ? `Cliquez une autre idee pour la lier a "${source.label}".`
    : "Cliquez une idee source, puis une idee cible.";
  canvasHint.classList.add("is-visible");
}

function deleteNode(id) {
  state.nodes = state.nodes.filter((node) => node.id !== id);
  state.links = state.links.filter((link) => link.source !== id && link.target !== id);
  state.selectedId = state.nodes[0]?.id || null;
  if (state.linkSourceId === id) state.linkSourceId = null;
  saveState();
  renderControls();
}

function removeLink(sourceId, targetId) {
  state.links = state.links.filter((link) => {
    return !((link.source === sourceId && link.target === targetId) || (link.source === targetId && link.target === sourceId));
  });
  saveState();
  renderControls();
}

function fitView() {
  if (!state.nodes.length) return;
  const xs = state.nodes.map((node) => node.x);
  const ys = state.nodes.map((node) => node.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const graphWidth = Math.max(280, maxX - minX + 220);
  const graphHeight = Math.max(220, maxY - minY + 220);
  state.scale = Math.min(1.25, Math.max(0.45, Math.min(width / graphWidth, height / graphHeight)));
  state.pan.x = -((minX + maxX) / 2) * state.scale;
  state.pan.y = -((minY + maxY) / 2) * state.scale;
  saveState();
}

function renderControls() {
  nodeCount.textContent = String(state.nodes.length);
  linkCount.textContent = String(state.links.length);
  renderLinkMode();
  renderSelects();
  renderDetails();
  renderIdeaList();
}

function renderSelects() {
  const options = state.nodes
    .map((node) => `<option value="${node.id}">${escapeHtml(node.label)}</option>`)
    .join("");
  sourceSelect.innerHTML = options || "<option>Aucune idee</option>";
  targetSelect.innerHTML = options || "<option>Aucune idee</option>";
  if (state.selectedId) sourceSelect.value = state.selectedId;
  const firstTarget = state.nodes.find((node) => node.id !== sourceSelect.value);
  if (firstTarget) targetSelect.value = firstTarget.id;
}

function renderDetails() {
  const node = findNode(state.selectedId);
  if (!node) {
    detailsPanel.innerHTML = '<div class="empty-state">Selectionnez une idee pour modifier son titre, la fixer ou supprimer ses liens.</div>';
    return;
  }

  const connections = linksForNode(node.id);
  const connectionHtml = connections.length
    ? connections.map((link) => {
      const otherId = link.source === node.id ? link.target : link.source;
      const other = findNode(otherId);
      if (!other) return "";
      return `<div class="connection-chip"><span>${escapeHtml(other.label)}</span><button type="button" data-unlink="${other.id}" title="Supprimer ce lien" aria-label="Supprimer ce lien">×</button></div>`;
    }).join("")
    : '<div class="empty-state">Aucun lien pour le moment.</div>';

  detailsPanel.innerHTML = `
    <div class="detail-card">
      <label for="detailTitle">Idee selectionnee</label>
      <input id="detailTitle" type="text" maxlength="80" value="${escapeAttribute(node.label)}">
      <div class="detail-actions">
        <button type="button" class="ghost-btn" id="toggleFixedBtn">${node.fixed ? "Liberer" : "Fixer"}</button>
        <button type="button" class="danger-btn" id="deleteNodeBtn">Supprimer</button>
      </div>
      <label>Connexions</label>
      <div class="connection-list">${connectionHtml}</div>
    </div>
  `;

  document.querySelector("#detailTitle").addEventListener("input", (event) => {
    node.label = event.target.value.trimStart();
    saveState();
    renderSelects();
    renderIdeaList();
  });
  document.querySelector("#toggleFixedBtn").addEventListener("click", () => {
    node.fixed = !node.fixed;
    node.vx = 0;
    node.vy = 0;
    saveState();
    renderControls();
  });
  document.querySelector("#deleteNodeBtn").addEventListener("click", () => deleteNode(node.id));
  detailsPanel.querySelectorAll("[data-unlink]").forEach((button) => {
    button.addEventListener("click", () => removeLink(node.id, button.dataset.unlink));
  });
}

function renderIdeaList() {
  const filtered = state.nodes.filter((node) => node.label.toLowerCase().includes(state.query));
  ideaList.innerHTML = filtered.map((node) => {
    const count = linksForNode(node.id).length;
    const selectedClass = state.selectedId === node.id ? " is-selected" : "";
    return `<button type="button" class="idea-item${selectedClass}" data-select="${node.id}">
      <span class="idea-title">${escapeHtml(node.label)}</span>
      <span class="idea-meta">${count} lien${count > 1 ? "s" : ""}${node.fixed ? " · fixe" : ""}</span>
    </button>`;
  }).join("") || '<div class="empty-state">Aucune idee ne correspond.</div>';

  ideaList.querySelectorAll("[data-select]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedId = button.dataset.select;
      saveState();
      renderControls();
    });
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

ideaForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const label = ideaInput.value.trim();
  if (!label) return;
  addIdea(label);
  ideaInput.value = "";
  ideaInput.focus();
});

linkForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addLink(sourceSelect.value, targetSelect.value);
});

searchInput.addEventListener("input", (event) => {
  state.query = event.target.value.trim().toLowerCase();
  renderIdeaList();
});

canvas.addEventListener("pointerdown", (event) => {
  const point = pointerPosition(event);
  const node = hitTest(point);
  state.lastPointer = point;
  state.pointerWorld = screenToWorld(point);
  canvas.setPointerCapture(event.pointerId);
  if (state.linkMode) {
    if (!node) return;
    if (!state.linkSourceId) {
      state.linkSourceId = node.id;
      state.selectedId = node.id;
    } else if (state.linkSourceId === node.id) {
      state.linkSourceId = null;
    } else {
      addLink(state.linkSourceId, node.id);
      state.selectedId = node.id;
      state.linkSourceId = node.id;
    }
    renderControls();
    return;
  }
  if (node) {
    const world = screenToWorld(point);
    state.selectedId = node.id;
    state.draggingId = node.id;
    state.dragOffset = { x: node.x - world.x, y: node.y - world.y };
    node.vx = 0;
    node.vy = 0;
    canvas.classList.add("dragging");
    renderControls();
  } else {
    state.isPanning = true;
    canvas.classList.add("dragging");
  }
});

canvas.addEventListener("pointermove", (event) => {
  const point = pointerPosition(event);
  const node = hitTest(point);
  state.hoveredId = node?.id || null;
  state.pointerWorld = screenToWorld(point);

  if (state.draggingId) {
    const dragged = findNode(state.draggingId);
    if (dragged) {
      const world = screenToWorld(point);
      dragged.x = world.x + state.dragOffset.x;
      dragged.y = world.y + state.dragOffset.y;
      saveState();
    }
  } else if (state.isPanning) {
    state.pan.x += point.x - state.lastPointer.x;
    state.pan.y += point.y - state.lastPointer.y;
    saveState();
  }

  state.lastPointer = point;
});

canvas.addEventListener("pointerup", (event) => {
  canvas.releasePointerCapture(event.pointerId);
  if (state.linkMode) return;
  state.draggingId = null;
  state.isPanning = false;
  canvas.classList.remove("dragging");
  saveState();
});

canvas.addEventListener("pointerleave", () => {
  state.hoveredId = null;
  state.pointerWorld = null;
});

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const point = pointerPosition(event);
  const before = screenToWorld(point);
  const factor = event.deltaY > 0 ? 0.92 : 1.08;
  state.scale = Math.min(2.1, Math.max(0.35, state.scale * factor));
  const after = screenToWorld(point);
  state.pan.x += (after.x - before.x) * state.scale;
  state.pan.y += (after.y - before.y) * state.scale;
  saveState();
}, { passive: false });

fitViewBtn.addEventListener("click", fitView);

linkModeBtn.addEventListener("click", () => {
  setLinkMode(!state.linkMode);
});

togglePhysicsBtn.addEventListener("click", () => {
  state.physics = !state.physics;
  togglePhysicsBtn.textContent = state.physics ? "⏸" : "▶";
});

clearBtn.addEventListener("click", () => {
  if (!state.nodes.length) return;
  state.nodes = [];
  state.links = [];
  state.selectedId = null;
  state.linkSourceId = null;
  saveState();
  renderControls();
});

seedBtn.addEventListener("click", seedDemo);

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.linkMode) {
    setLinkMode(false);
  }
});

window.addEventListener("resize", () => {
  resizeCanvas();
  draw();
});

loadState();
resizeCanvas();
fitView();
renderControls();
cancelAnimationFrame(rafId);
tick();
