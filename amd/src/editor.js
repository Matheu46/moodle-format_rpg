// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Interactive visual RPG map editor for teachers in format_rpg.
 *
 * Allows painting ground and decor layers from the full Kenney Tiny Town and
 * Tiny Dungeon tilesets, toggling tile collisions, positioning Moodle activities,
 * portals and spawn point, customizing activity sprites, and saving via AJAX.
 *
 * @module     format_rpg/editor
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Notification from 'core/notification';
import {getStrings} from 'core/str';
import {add as addToast} from 'core/toast';
import {MAP_COLS, MAP_ROWS, buildSectionMap} from 'format_rpg/local/map_builder';
import {SRC_TILE_SIZE, TILE_SIZE, TILES} from 'format_rpg/local/sprites';

const SHEET_COLS = 12;
const SHEET_ROWS = 11;
const PALETTE_TILE = 30;
const MAX_HISTORY = 50;

/**
 * Load an image asynchronously.
 *
 * @param {string} src Image URL.
 * @returns {Promise<HTMLImageElement>}
 */
const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load asset: ${src}`));
    img.src = src;
});

/**
 * Compare two tile references for equality.
 *
 * @param {Object|null} a First tile.
 * @param {Object|null} b Second tile.
 * @returns {boolean}
 */
const sameTile = (a, b) => {
    if (!a && !b) {
        return true;
    }
    if (!a || !b) {
        return false;
    }
    return a.sheet === b.sheet && a.col === b.col && a.row === b.row;
};

/**
 * Draw a single tile onto a canvas context.
 *
 * @param {CanvasRenderingContext2D} ctx Canvas context.
 * @param {Object} sheets Loaded spritesheets.
 * @param {Object|null} tile Tile spec.
 * @param {number} dx Destination X.
 * @param {number} dy Destination Y.
 * @param {number} size Rendered tile size.
 */
const drawTile = (ctx, sheets, tile, dx, dy, size = TILE_SIZE) => {
    if (!tile) {
        return;
    }
    const img = sheets[tile.sheet];
    if (!img || !img.complete) {
        return;
    }
    ctx.drawImage(
        img,
        tile.col * SRC_TILE_SIZE,
        tile.row * SRC_TILE_SIZE,
        SRC_TILE_SIZE,
        SRC_TILE_SIZE,
        dx,
        dy,
        size,
        size
    );
};

/**
 * Initialize the visual RPG map editor inside the given root element.
 *
 * @param {string} rootId Root element ID.
 */
export const init = (rootId) => {
    const root = document.getElementById(rootId);
    if (!root) {
        return;
    }

    const courseId = Number(root.dataset.courseid);
    const initialSectionNum = Number(root.dataset.initialSection || 0);
    const dataScript = root.querySelector('[data-region="editor-map-data"]');
    const mapCanvas = root.querySelector('[data-region="editor-canvas"]');
    const paletteCanvas = root.querySelector('[data-region="palette-canvas"]');
    const spriteCanvas = root.querySelector('[data-region="sprite-palette-canvas"]');
    const sectionSelect = root.querySelector('[data-action="editor-select-section"]');
    const undoBtn = root.querySelector('[data-action="editor-undo"]');
    const redoBtn = root.querySelector('[data-action="editor-redo"]');
    const saveBtn = root.querySelector('[data-action="editor-save"]');
    const resetBtn = root.querySelector('[data-action="editor-reset"]');
    const gridToggle = root.querySelector('[data-action="toggle-grid"]');
    const solidToggle = root.querySelector('[data-action="toggle-solid"]');
    const paintToolsGroup = root.querySelector('[data-region="paint-tools"]');
    const palettePanel = root.querySelector('[data-region="palette-panel"]');
    const entitiesPanel = root.querySelector('[data-region="entities-panel"]');
    const selectedTileInfo = root.querySelector('[data-region="selected-tile-info"]');
    const activityListEl = root.querySelector('[data-region="editor-activity-list"]');
    const spritePickerBox = root.querySelector('[data-region="sprite-picker-box"]');
    const spritePickerLabel = root.querySelector('[data-region="sprite-picker-label"]');

    if (!dataScript || !mapCanvas || !paletteCanvas) {
        return;
    }

    let mapData;
    try {
        mapData = JSON.parse(dataScript.textContent);
    } catch (err) {
        Notification.exception(err);
        return;
    }

    if (!mapData.sections || mapData.sections.length === 0) {
        return;
    }

    const state = {
        sectionIndex: 0,
        map: null,
        layer: 'ground',
        tool: 'paint',
        activeSheet: 'town',
        selectedTile: {sheet: 'town', col: 0, row: 0},
        selectedEntityKey: 'spawn',
        showGrid: true,
        showSolid: true,
        hoverTile: null,
        isPointerDown: false,
        pointerErase: false,
        sheets: null,
        strings: {},
        history: [],
        redoStack: [],
    };

    const initialIdx = initialSectionNum > 0
        ? mapData.sections.findIndex((s) => Number(s.num) === initialSectionNum)
        : 0;
    state.sectionIndex = initialIdx >= 0 ? initialIdx : 0;

    mapCanvas.width = MAP_COLS * TILE_SIZE;
    mapCanvas.height = MAP_ROWS * TILE_SIZE;
    paletteCanvas.width = SHEET_COLS * PALETTE_TILE;
    paletteCanvas.height = SHEET_ROWS * PALETTE_TILE;
    if (spriteCanvas) {
        spriteCanvas.width = SHEET_COLS * PALETTE_TILE;
        spriteCanvas.height = SHEET_ROWS * PALETTE_TILE;
    }

    const mapCtx = mapCanvas.getContext('2d');
    const paletteCtx = paletteCanvas.getContext('2d');
    const spriteCtx = spriteCanvas ? spriteCanvas.getContext('2d') : null;

    /**
     * Render the tileset palette canvas.
     */
    const renderPalette = () => {
        if (!state.sheets) {
            return;
        }
        paletteCtx.imageSmoothingEnabled = false;
        paletteCtx.clearRect(0, 0, paletteCanvas.width, paletteCanvas.height);

        const img = state.sheets[state.activeSheet];
        paletteCtx.drawImage(img, 0, 0, paletteCanvas.width, paletteCanvas.height);

        // Subtle grid lines.
        paletteCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        paletteCtx.lineWidth = 1;
        for (let x = 0; x <= SHEET_COLS; x++) {
            paletteCtx.beginPath();
            paletteCtx.moveTo(x * PALETTE_TILE, 0);
            paletteCtx.lineTo(x * PALETTE_TILE, paletteCanvas.height);
            paletteCtx.stroke();
        }
        for (let y = 0; y <= SHEET_ROWS; y++) {
            paletteCtx.beginPath();
            paletteCtx.moveTo(0, y * PALETTE_TILE);
            paletteCtx.lineTo(paletteCanvas.width, y * PALETTE_TILE);
            paletteCtx.stroke();
        }

        // Highlight selected tile if on active sheet.
        if (state.selectedTile && state.selectedTile.sheet === state.activeSheet) {
            paletteCtx.strokeStyle = '#fde047';
            paletteCtx.lineWidth = 3;
            paletteCtx.strokeRect(
                (state.selectedTile.col * PALETTE_TILE) + 1.5,
                (state.selectedTile.row * PALETTE_TILE) + 1.5,
                PALETTE_TILE - 3,
                PALETTE_TILE - 3
            );
        }

        if (selectedTileInfo && state.selectedTile) {
            selectedTileInfo.textContent = `${state.selectedTile.sheet} (${state.selectedTile.col}, ${state.selectedTile.row})`;
        }
    };

    /**
     * Render the activity sprite picker canvas (Tiny Dungeon characters & items).
     */
    const renderSpritePicker = () => {
        if (!spriteCtx || !state.sheets || !state.map) {
            return;
        }
        spriteCtx.imageSmoothingEnabled = false;
        spriteCtx.clearRect(0, 0, spriteCanvas.width, spriteCanvas.height);
        spriteCtx.drawImage(state.sheets.dungeon, 0, 0, spriteCanvas.width, spriteCanvas.height);

        if (state.selectedEntityKey.startsWith('cm:')) {
            const cmId = Number(state.selectedEntityKey.slice(3));
            const ent = state.map.entities.find((e) => Number(e.activity.id) === cmId);
            if (ent && ent.sprite && ent.sprite.sheet === 'dungeon') {
                spriteCtx.strokeStyle = '#fde047';
                spriteCtx.lineWidth = 3;
                spriteCtx.strokeRect(
                    (ent.sprite.col * PALETTE_TILE) + 1.5,
                    (ent.sprite.row * PALETTE_TILE) + 1.5,
                    PALETTE_TILE - 3,
                    PALETTE_TILE - 3
                );
            }
        }
    };

    /**
     * Render the main 20x12 map editor canvas.
     */
    const renderMap = () => {
        if (!state.sheets || !state.map) {
            return;
        }
        const m = state.map;
        mapCtx.imageSmoothingEnabled = false;
        mapCtx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);

        // 1. Ground and decor tiles.
        for (let y = 0; y < MAP_ROWS; y++) {
            for (let x = 0; x < MAP_COLS; x++) {
                const px = x * TILE_SIZE;
                const py = y * TILE_SIZE;
                drawTile(mapCtx, state.sheets, m.ground[y][x], px, py);
                if (m.decor[y][x]) {
                    drawTile(mapCtx, state.sheets, m.decor[y][x], px, py);
                }
            }
        }

        // 2. Collision overlay.
        if (state.showSolid || state.layer === 'solid') {
            mapCtx.save();
            mapCtx.fillStyle = 'rgba(239, 68, 68, 0.38)';
            for (let y = 0; y < MAP_ROWS; y++) {
                for (let x = 0; x < MAP_COLS; x++) {
                    if (m.solid[y][x]) {
                        mapCtx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
                    }
                }
            }
            mapCtx.restore();
        }

        // 3. Portals.
        m.portals.forEach((p) => {
            const cx = (p.x * TILE_SIZE) + (TILE_SIZE / 2);
            const cy = (p.y * TILE_SIZE) + (TILE_SIZE / 2);
            mapCtx.save();
            mapCtx.fillStyle = 'rgba(14, 165, 233, 0.35)';
            mapCtx.strokeStyle = '#38bdf8';
            mapCtx.lineWidth = 3;
            mapCtx.beginPath();
            mapCtx.arc(cx, cy, TILE_SIZE * 0.42, 0, Math.PI * 2);
            mapCtx.fill();
            mapCtx.stroke();
            mapCtx.fillStyle = '#ffffff';
            mapCtx.font = 'bold 18px system-ui, sans-serif';
            mapCtx.textAlign = 'center';
            mapCtx.textBaseline = 'middle';
            mapCtx.fillText(p.direction === 'prev' ? '←' : '→', cx, cy);
            mapCtx.restore();
        });

        // 4. Spawn marker + hero preview.
        const sp = m.spawn.center;
        drawTile(mapCtx, state.sheets, TILES.HERO, sp.x * TILE_SIZE, sp.y * TILE_SIZE);
        mapCtx.save();
        mapCtx.strokeStyle = '#22c55e';
        mapCtx.lineWidth = 3;
        mapCtx.strokeRect((sp.x * TILE_SIZE) + 2, (sp.y * TILE_SIZE) + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        mapCtx.restore();

        // 5. Moodle activities.
        m.entities.forEach((ent) => {
            const px = ent.x * TILE_SIZE;
            const py = ent.y * TILE_SIZE;
            drawTile(mapCtx, state.sheets, ent.sprite, px, py);

            const isSelected = state.layer === 'entities' && state.selectedEntityKey === `cm:${ent.activity.id}`;
            if (isSelected) {
                mapCtx.save();
                mapCtx.strokeStyle = '#fde047';
                mapCtx.lineWidth = 3;
                mapCtx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
                mapCtx.restore();
            }

            // Compact name caption under sprite.
            const label = ent.activity.name.length > 14 ? ent.activity.name.slice(0, 13) + '…' : ent.activity.name;
            mapCtx.save();
            mapCtx.font = '600 11px system-ui, sans-serif';
            const tw = mapCtx.measureText(label).width + 8;
            const lx = Math.max(2, Math.min(mapCanvas.width - tw - 2, px + (TILE_SIZE / 2) - (tw / 2)));
            const ly = py + TILE_SIZE - 14;
            mapCtx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            mapCtx.fillRect(lx, ly, tw, 15);
            mapCtx.fillStyle = '#ffffff';
            mapCtx.textAlign = 'center';
            mapCtx.textBaseline = 'middle';
            mapCtx.fillText(label, lx + (tw / 2), ly + 8);
            mapCtx.restore();
        });

        // 6. Optional grid overlay.
        if (state.showGrid) {
            mapCtx.save();
            mapCtx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            mapCtx.lineWidth = 1;
            for (let x = 0; x <= MAP_COLS; x++) {
                mapCtx.beginPath();
                mapCtx.moveTo(x * TILE_SIZE, 0);
                mapCtx.lineTo(x * TILE_SIZE, mapCanvas.height);
                mapCtx.stroke();
            }
            for (let y = 0; y <= MAP_ROWS; y++) {
                mapCtx.beginPath();
                mapCtx.moveTo(0, y * TILE_SIZE);
                mapCtx.lineTo(mapCanvas.width, y * TILE_SIZE);
                mapCtx.stroke();
            }
            mapCtx.restore();
        }

        // 7. Hover highlight.
        if (state.hoverTile) {
            mapCtx.save();
            mapCtx.strokeStyle = '#fde047';
            mapCtx.lineWidth = 2;
            mapCtx.strokeRect(
                (state.hoverTile.x * TILE_SIZE) + 1,
                (state.hoverTile.y * TILE_SIZE) + 1,
                TILE_SIZE - 2,
                TILE_SIZE - 2
            );
            mapCtx.restore();
        }
    };

    /**
     * Rebuild the sidebar list of activities for the currently edited section.
     */
    const rebuildActivityList = () => {
        if (!activityListEl || !state.map) {
            return;
        }
        activityListEl.innerHTML = '';

        state.map.entities.forEach((ent) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'list-group-item list-group-item-action py-1 px-2 d-flex justify-content-between align-items-center';
            btn.dataset.entityPick = `cm:${ent.activity.id}`;
            if (state.selectedEntityKey === `cm:${ent.activity.id}`) {
                btn.classList.add('active');
            }

            const titleSpan = document.createElement('span');
            titleSpan.className = 'text-truncate me-2';
            titleSpan.textContent = ent.activity.name;

            const coordsBadge = document.createElement('span');
            coordsBadge.className = 'badge text-bg-secondary';
            coordsBadge.textContent = `${ent.x},${ent.y}`;

            btn.appendChild(titleSpan);
            btn.appendChild(coordsBadge);
            btn.addEventListener('click', () => {
                selectEntityKey(`cm:${ent.activity.id}`);
            });
            activityListEl.appendChild(btn);
        });
    };

    /**
     * Highlight the active entity pick button and toggle the sprite picker if an activity is selected.
     *
     * @param {string} key Entity key ('spawn', 'portal_prev', 'portal_next', or 'cm:<id>').
     */
    const selectEntityKey = (key) => {
        state.selectedEntityKey = key;

        root.querySelectorAll('[data-entity-pick]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.entityPick === key);
        });

        if (spritePickerBox && spritePickerLabel) {
            if (key.startsWith('cm:') && state.map) {
                const cmId = Number(key.slice(3));
                const ent = state.map.entities.find((e) => Number(e.activity.id) === cmId);
                if (ent) {
                    spritePickerLabel.textContent = ent.activity.name;
                    spritePickerBox.classList.remove('d-none');
                    renderSpritePicker();
                }
            } else {
                spritePickerBox.classList.add('d-none');
            }
        }
        renderMap();
    };

    /**
     * Load a section into the editor by index.
     *
     * @param {number} idx Section index.
     */
    const loadEditorSection = (idx) => {
        state.sectionIndex = idx;
        state.map = buildSectionMap(mapData.sections, idx);
        state.history = [];
        state.redoStack = [];
        updateHistoryButtons();
        if (sectionSelect) {
            sectionSelect.value = String(state.map.section.num);
        }
        rebuildActivityList();
        selectEntityKey('spawn');
        renderMap();
    };

    /**
     * Flood fill contiguous ground tiles starting at (startX, startY).
     *
     * @param {number} startX Tile X.
     * @param {number} startY Tile Y.
     * @param {Object} newTile Replacement tile.
     */
    const floodFillGround = (startX, startY, newTile) => {
        const target = state.map.ground[startY][startX];
        if (sameTile(target, newTile)) {
            return;
        }
        const queue = [{x: startX, y: startY}];
        const visited = new Set();

        while (queue.length > 0) {
            const {x, y} = queue.shift();
            const key = `${x},${y}`;
            if (visited.has(key) || x < 0 || y < 0 || x >= MAP_COLS || y >= MAP_ROWS) {
                continue;
            }
            if (!sameTile(state.map.ground[y][x], target)) {
                continue;
            }
            visited.add(key);
            state.map.ground[y][x] = {...newTile};
            queue.push({x: x + 1, y}, {x: x - 1, y}, {x, y: y + 1}, {x, y: y - 1});
        }
    };

    /**
     * Apply the active layer/tool action at tile (tx, ty).
     *
     * @param {number} tx Tile X.
     * @param {number} ty Tile Y.
     * @param {boolean} forceErase True when right-clicking.
     */
    const applyAtTile = (tx, ty, forceErase = false) => {
        if (!state.map || tx < 0 || ty < 0 || tx >= MAP_COLS || ty >= MAP_ROWS) {
            return;
        }

        if (state.layer === 'entities') {
            if (state.selectedEntityKey === 'spawn') {
                state.map.spawn.center = {x: tx, y: ty};
                state.map.solid[ty][tx] = false;
            } else if (state.selectedEntityKey === 'portal_prev') {
                const p = state.map.portals.find((pt) => pt.direction === 'prev');
                if (p) {
                    p.x = tx;
                    p.y = ty;
                    state.map.solid[ty][tx] = false;
                }
            } else if (state.selectedEntityKey === 'portal_next') {
                const p = state.map.portals.find((pt) => pt.direction === 'next');
                if (p) {
                    p.x = tx;
                    p.y = ty;
                    state.map.solid[ty][tx] = false;
                }
            } else if (state.selectedEntityKey.startsWith('cm:')) {
                const cmId = Number(state.selectedEntityKey.slice(3));
                const ent = state.map.entities.find((e) => Number(e.activity.id) === cmId);
                if (ent) {
                    ent.x = tx;
                    ent.y = ty;
                    state.map.solid[ty][tx] = false;
                    rebuildActivityList();
                }
            }
            renderMap();
            return;
        }

        const erasing = forceErase || state.tool === 'erase';

        if (state.layer === 'solid') {
            state.map.solid[ty][tx] = !erasing;
        } else if (state.layer === 'ground') {
            if (erasing) {
                state.map.ground[ty][tx] = null;
            } else if (state.tool === 'fill') {
                floodFillGround(tx, ty, state.selectedTile);
            } else {
                state.map.ground[ty][tx] = {...state.selectedTile};
            }
        } else if (state.layer === 'decor') {
            state.map.decor[ty][tx] = erasing ? null : {...state.selectedTile};
        }

        renderMap();
    };

    /**
     * Convert a pointer event on a canvas to tile coordinates.
     *
     * @param {HTMLCanvasElement} canvas Target canvas.
     * @param {PointerEvent} e Pointer event.
     * @param {number} cols Grid columns.
     * @param {number} rows Grid rows.
     * @param {number} tileSize Tile pixel size.
     * @returns {{x: number, y: number}}
     */
    const pointerToTile = (canvas, e, cols, rows, tileSize) => {
        const rect = canvas.getBoundingClientRect();
        const px = (e.clientX - rect.left) * (canvas.width / rect.width);
        const py = (e.clientY - rect.top) * (canvas.height / rect.height);
        return {
            x: Math.max(0, Math.min(cols - 1, Math.floor(px / tileSize))),
            y: Math.max(0, Math.min(rows - 1, Math.floor(py / tileSize))),
        };
    };

    /**
     * Serialize the current edited section map to a compact JSON object.
     *
     * @returns {Object}
     */
    const serializeCurrentMap = () => {
        const m = state.map;
        const prevPortal = m.portals.find((p) => p.direction === 'prev');
        const nextPortal = m.portals.find((p) => p.direction === 'next');
        const activities = {};

        m.entities.forEach((ent) => {
            activities[String(ent.activity.id)] = {
                x: ent.x,
                y: ent.y,
                sprite: ent.sprite,
            };
        });

        return {
            version: 1,
            cols: MAP_COLS,
            rows: MAP_ROWS,
            ground: m.ground,
            decor: m.decor,
            solid: m.solid,
            spawn: {x: m.spawn.center.x, y: m.spawn.center.y},
            portals: {
                prev: prevPortal ? {x: prevPortal.x, y: prevPortal.y} : null,
                next: nextPortal ? {x: nextPortal.x, y: nextPortal.y} : null,
            },
            activities,
        };
    };

    /**
     * Update Undo/Redo button disabled states.
     */
    const updateHistoryButtons = () => {
        if (undoBtn) {
            undoBtn.disabled = state.history.length === 0;
        }
        if (redoBtn) {
            redoBtn.disabled = state.redoStack.length === 0;
        }
    };

    /**
     * Push a deep snapshot of the current map onto the undo history stack.
     */
    const pushHistory = () => {
        if (!state.map) {
            return;
        }
        state.history.push(JSON.stringify(serializeCurrentMap()));
        if (state.history.length > MAX_HISTORY) {
            state.history.shift();
        }
        state.redoStack = [];
        updateHistoryButtons();
    };

    /**
     * Restore a serialized map snapshot into the live editor state.
     *
     * @param {string} snapshotJson Serialized map JSON.
     */
    const restoreSnapshot = (snapshotJson) => {
        const snap = JSON.parse(snapshotJson);
        const section = mapData.sections[state.sectionIndex];
        const prevCustom = section.custommap;
        section.custommap = snap;
        state.map = buildSectionMap(mapData.sections, state.sectionIndex);
        section.custommap = prevCustom;
        rebuildActivityList();
        renderSpritePicker();
        renderMap();
    };

    /**
     * Undo the last edit action.
     */
    const undo = () => {
        if (!state.map || state.history.length === 0) {
            return;
        }
        state.redoStack.push(JSON.stringify(serializeCurrentMap()));
        const previous = state.history.pop();
        restoreSnapshot(previous);
        updateHistoryButtons();
    };

    /**
     * Redo the last undone action.
     */
    const redo = () => {
        if (!state.map || state.redoStack.length === 0) {
            return;
        }
        state.history.push(JSON.stringify(serializeCurrentMap()));
        const next = state.redoStack.pop();
        restoreSnapshot(next);
        updateHistoryButtons();
    };

    /**
     * Save or reset the current section map via Moodle Web Service.
     *
     * @param {boolean} reset If true, clears the custom map in DB.
     */
    const persistMap = (reset = false) => {
        const payload = reset ? '' : JSON.stringify(serializeCurrentMap());
        const section = state.map.section;

        if (saveBtn) {
            saveBtn.disabled = true;
        }
        if (resetBtn) {
            resetBtn.disabled = true;
        }

        Promise.resolve(Ajax.call([{
            methodname: 'format_rpg_save_map',
            args: {
                courseid: courseId,
                sectionid: section.id,
                mapjson: payload,
            },
        }])[0]).then(() => {
            section.custommap = reset ? null : JSON.parse(payload);
            if (reset) {
                loadEditorSection(state.sectionIndex);
                addToast(state.strings.editorresetdone, {type: 'info'});
            } else {
                addToast(state.strings.editorsaved, {type: 'success'});
            }
            return undefined;
        }).catch(Notification.exception).finally(() => {
            if (saveBtn) {
                saveBtn.disabled = false;
            }
            if (resetBtn) {
                resetBtn.disabled = false;
            }
        });
    };

    // Bind layer buttons.
    root.querySelectorAll('[data-layer]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.layer = btn.dataset.layer;
            root.querySelectorAll('[data-layer]').forEach((b) => {
                const active = b.dataset.layer === state.layer;
                b.classList.toggle('active', active);
                b.classList.toggle('btn-primary', active);
                b.classList.toggle('btn-outline-primary', !active);
            });

            const isEntities = state.layer === 'entities';
            if (paintToolsGroup) {
                paintToolsGroup.classList.toggle('d-none', isEntities);
            }
            if (palettePanel) {
                palettePanel.classList.toggle('d-none', isEntities);
            }
            if (entitiesPanel) {
                entitiesPanel.classList.toggle('d-none', !isEntities);
            }
            renderMap();
        });
    });

    // Bind paint tool buttons.
    root.querySelectorAll('[data-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.tool = btn.dataset.tool;
            root.querySelectorAll('[data-tool]').forEach((b) => {
                const active = b.dataset.tool === state.tool;
                b.classList.toggle('active', active);
                b.classList.toggle('btn-secondary', active);
                b.classList.toggle('btn-outline-secondary', !active);
            });
        });
    });

    // Bind tileset sheet tabs.
    root.querySelectorAll('[data-sheet]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.activeSheet = btn.dataset.sheet;
            root.querySelectorAll('[data-sheet]').forEach((b) => {
                const active = b.dataset.sheet === state.activeSheet;
                b.classList.toggle('active', active);
                b.classList.toggle('btn-secondary', active);
                b.classList.toggle('btn-outline-secondary', !active);
            });
            renderPalette();
        });
    });

    // Bind static entity pickers (spawn, portals).
    root.querySelectorAll('[data-entity-pick]').forEach((btn) => {
        btn.addEventListener('click', () => selectEntityKey(btn.dataset.entityPick));
    });

    // Grid & collision overlays.
    if (gridToggle) {
        gridToggle.addEventListener('change', () => {
            state.showGrid = gridToggle.checked;
            renderMap();
        });
    }
    if (solidToggle) {
        solidToggle.addEventListener('change', () => {
            state.showSolid = solidToggle.checked;
            renderMap();
        });
    }

    // Section dropdown.
    if (sectionSelect) {
        sectionSelect.addEventListener('change', () => {
            const idx = mapData.sections.findIndex((s) => Number(s.num) === Number(sectionSelect.value));
            if (idx !== -1) {
                loadEditorSection(idx);
            }
        });
    }

    // Undo, redo, save & reset buttons.
    if (undoBtn) {
        undoBtn.addEventListener('click', undo);
    }
    if (redoBtn) {
        redoBtn.addEventListener('click', redo);
    }
    if (saveBtn) {
        saveBtn.addEventListener('click', () => persistMap(false));
    }
    if (resetBtn) {
        resetBtn.addEventListener('click', () => persistMap(true));
    }

    // Keyboard shortcuts: Ctrl+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo).
    window.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) {
            return;
        }
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            return;
        }
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            undo();
        } else if ((key === 'z' && e.shiftKey) || key === 'y') {
            e.preventDefault();
            redo();
        }
    });

    // Palette canvas click to select tile.
    paletteCanvas.addEventListener('pointerdown', (e) => {
        const pt = pointerToTile(paletteCanvas, e, SHEET_COLS, SHEET_ROWS, PALETTE_TILE);
        state.selectedTile = {sheet: state.activeSheet, col: pt.x, row: pt.y};
        if (state.tool === 'erase') {
            state.tool = 'paint';
            root.querySelectorAll('[data-tool]').forEach((b) => {
                const active = b.dataset.tool === 'paint';
                b.classList.toggle('active', active);
                b.classList.toggle('btn-secondary', active);
                b.classList.toggle('btn-outline-secondary', !active);
            });
        }
        renderPalette();
    });

    // Sprite picker canvas click to customize activity sprite.
    if (spriteCanvas) {
        spriteCanvas.addEventListener('pointerdown', (e) => {
            if (!state.selectedEntityKey.startsWith('cm:') || !state.map) {
                return;
            }
            const pt = pointerToTile(spriteCanvas, e, SHEET_COLS, SHEET_ROWS, PALETTE_TILE);
            const cmId = Number(state.selectedEntityKey.slice(3));
            const ent = state.map.entities.find((item) => Number(item.activity.id) === cmId);
            if (ent) {
                pushHistory();
                ent.sprite = {sheet: 'dungeon', col: pt.x, row: pt.y};
                renderSpritePicker();
                renderMap();
            }
        });
    }

    // Map canvas paint / drag / erase.
    mapCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    mapCanvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pushHistory();
        state.isPointerDown = true;
        state.pointerErase = (e.button === 2);
        const pt = pointerToTile(mapCanvas, e, MAP_COLS, MAP_ROWS, TILE_SIZE);
        state.hoverTile = pt;
        applyAtTile(pt.x, pt.y, state.pointerErase);
    });
    mapCanvas.addEventListener('pointermove', (e) => {
        const pt = pointerToTile(mapCanvas, e, MAP_COLS, MAP_ROWS, TILE_SIZE);
        const changed = !state.hoverTile || state.hoverTile.x !== pt.x || state.hoverTile.y !== pt.y;
        state.hoverTile = pt;
        if (state.isPointerDown && changed && state.layer !== 'entities' && state.tool !== 'fill') {
            applyAtTile(pt.x, pt.y, state.pointerErase);
        } else if (changed) {
            renderMap();
        }
    });
    window.addEventListener('pointerup', () => {
        state.isPointerDown = false;
        state.pointerErase = false;
    });
    mapCanvas.addEventListener('pointerleave', () => {
        state.hoverTile = null;
        renderMap();
    });

    // Load assets and strings, then start editor.
    Promise.all([
        loadImage(mapData.assets.town),
        loadImage(mapData.assets.dungeon),
        getStrings([
            {key: 'editorsaved', component: 'format_rpg'},
            {key: 'editorresetdone', component: 'format_rpg'},
        ]),
    ]).then(([townImg, dungeonImg, localized]) => {
        state.sheets = {town: townImg, dungeon: dungeonImg};
        state.strings = {
            editorsaved: localized[0],
            editorresetdone: localized[1],
        };
        loadEditorSection(state.sectionIndex);
        renderPalette();
        return undefined;
    }).catch(Notification.exception);
};
