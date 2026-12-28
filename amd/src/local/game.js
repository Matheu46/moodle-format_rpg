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
 * Core interactive RPG loop, input handling, collision, and portal navigation.
 *
 * @module     format_rpg/local/game
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {MAP_COLS, MAP_ROWS, buildSectionMap} from 'format_rpg/local/map_builder';
import {renderScene} from 'format_rpg/local/renderer';
import {TILE_SIZE} from 'format_rpg/local/sprites';

const PLAYER_SPEED = 230; // Pixels per second.
const INTERACT_DISTANCE = TILE_SIZE * 1.45;
const PORTAL_COOLDOWN_MS = 600;

/**
 * Interactive 2D RPG controller for a Moodle course.
 */
export default class RpgGame {
    /**
     * @param {Object} config Game configuration.
     * @param {HTMLCanvasElement} config.canvas Target canvas element.
     * @param {Object} config.sheets Loaded spritesheet images.
     * @param {Array} config.sections Course sections payload.
     * @param {Object} config.strings Localized UI strings.
     * @param {Function} config.onSectionChange Callback(sectionIndex, section).
     * @param {Function} config.onInteract Callback(activity).
     * @param {Function} config.onPromptChange Callback(text|null).
     */
    constructor({canvas, sheets, sections, strings, onSectionChange, onInteract, onPromptChange}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.sheets = sheets;
        this.sections = sections;
        this.strings = strings;
        this.onSectionChange = onSectionChange;
        this.onInteract = onInteract;
        this.onPromptChange = onPromptChange;

        this.canvas.width = MAP_COLS * TILE_SIZE;
        this.canvas.height = MAP_ROWS * TILE_SIZE;

        this.keys = new Set();
        this.targetTile = null;
        this.pendingInteract = null;
        this.hoveredEntity = null;
        this.nearbyEntity = null;
        this.lastPrompt = null;
        this.portalCooldownUntil = 0;
        this.transitionAlpha = 0;
        this.paused = false;
        this.lastFrameTime = 0;
        this.rafId = null;

        this.player = {
            px: 3 * TILE_SIZE,
            py: 6 * TILE_SIZE,
            facing: 'right',
            moving: false,
        };

        const initialIdx = Math.max(0, sections.findIndex((s) => s.iscurrent));
        this.loadSection(initialIdx, 'center');
        this.bindEvents();
        this.start();
    }

    /**
     * Load a section map by index and position the player.
     *
     * @param {number} index Section index.
     * @param {string} entryPoint 'center' | 'fromLeft' | 'fromRight'.
     */
    loadSection(index, entryPoint = 'center') {
        if (index < 0 || index >= this.sections.length) {
            return;
        }
        this.map = buildSectionMap(this.sections, index);
        const spawn = this.map.spawn[entryPoint] || this.map.spawn.center;
        this.player.px = spawn.x * TILE_SIZE;
        this.player.py = spawn.y * TILE_SIZE;
        this.player.moving = false;
        this.targetTile = null;
        this.pendingInteract = null;
        this.hoveredEntity = null;
        this.nearbyEntity = null;
        this.transitionAlpha = 1;
        this.portalCooldownUntil = performance.now() + PORTAL_COOLDOWN_MS;

        if (this.onSectionChange) {
            this.onSectionChange(index, this.map.section);
        }
    }

    /**
     * Refresh course sections data in place (e.g. after completing an activity)
     * without resetting the player's position or causing a transition fade.
     *
     * @param {Array} newSections Updated sections array from Moodle.
     */
    refreshSections(newSections) {
        if (!Array.isArray(newSections) || newSections.length === 0) {
            return;
        }
        const currentNum = this.map ? this.map.section.num : null;
        this.sections = newSections;

        let idx = currentNum !== null
            ? this.sections.findIndex((s) => Number(s.num) === Number(currentNum))
            : 0;
        if (idx < 0) {
            idx = 0;
        }

        this.map = buildSectionMap(this.sections, idx);
        this.hoveredEntity = null;
        this.nearbyEntity = null;

        if (this.onSectionChange) {
            this.onSectionChange(idx, this.map.section);
        }
    }

    /**
     * Navigate to a section by its Moodle section number.
     *
     * @param {number} sectionNum Moodle section number.
     */
    goToSectionNumber(sectionNum) {
        const idx = this.sections.findIndex((s) => Number(s.num) === Number(sectionNum));
        if (idx !== -1) {
            this.loadSection(idx, 'center');
        }
    }

    /**
     * Navigate to the previous section if available.
     */
    goToPrevious() {
        if (this.map.sectionIndex > 0) {
            this.loadSection(this.map.sectionIndex - 1, 'fromRight');
        }
    }

    /**
     * Navigate to the next section if available.
     */
    goToNext() {
        if (this.map.sectionIndex < this.sections.length - 1) {
            this.loadSection(this.map.sectionIndex + 1, 'fromLeft');
        }
    }

    /**
     * Pause or resume player input and movement updates (e.g. while a modal is open).
     *
     * @param {boolean} paused True to freeze input and movement.
     */
    setPaused(paused) {
        this.paused = Boolean(paused);
        if (this.paused) {
            this.keys.clear();
            this.targetTile = null;
            this.pendingInteract = null;
            this.player.moving = false;
        }
    }

    /**
     * Bind keyboard and pointer listeners.
     */
    bindEvents() {
        this.handleKeyDown = (e) => {
            if (this.paused) {
                return;
            }
            const key = e.key.toLowerCase();
            if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key) &&
                    document.activeElement === this.canvas) {
                e.preventDefault();
            }
            if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
                this.keys.add(key);
                this.targetTile = null;
                this.pendingInteract = null;
            }
            if ((key === 'e' || key === 'enter' || key === ' ') && document.activeElement === this.canvas) {
                if (this.nearbyEntity) {
                    this.onInteract(this.nearbyEntity.activity);
                }
            }
        };

        this.handleKeyUp = (e) => {
            this.keys.delete(e.key.toLowerCase());
        };

        this.handlePointerMove = (e) => {
            const tile = this.getTileFromPointer(e);
            this.hoveredEntity = this.findEntityAtTile(tile.x, tile.y);
        };

        this.handlePointerDown = (e) => {
            if (this.paused) {
                return;
            }
            this.canvas.focus();
            const tile = this.getTileFromPointer(e);
            if (!this.map.section.available) {
                return;
            }

            // Clicked directly on an activity NPC/object.
            const entity = this.findEntityAtTile(tile.x, tile.y);
            if (entity) {
                const dist = this.distanceToTile(entity.x, entity.y);
                if (dist <= INTERACT_DISTANCE) {
                    this.onInteract(entity.activity);
                } else {
                    this.targetTile = {x: entity.x, y: entity.y};
                    this.pendingInteract = entity;
                }
                return;
            }

            // Clicked on a walkable tile or portal.
            if (this.isWalkableTile(tile.x, tile.y)) {
                this.targetTile = tile;
                this.pendingInteract = null;
            }
        };

        window.addEventListener('keydown', this.handleKeyDown);
        window.addEventListener('keyup', this.handleKeyUp);
        this.canvas.addEventListener('pointermove', this.handlePointerMove);
        this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    }

    /**
     * Convert pointer event coordinates to map tile coordinates.
     *
     * @param {PointerEvent} e Pointer event.
     * @returns {{x: number, y: number}}
     */
    getTileFromPointer(e) {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;
        const px = (e.clientX - rect.left) * scaleX;
        const py = (e.clientY - rect.top) * scaleY;
        return {
            x: Math.max(0, Math.min(MAP_COLS - 1, Math.floor(px / TILE_SIZE))),
            y: Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(py / TILE_SIZE))),
        };
    }

    /**
     * Find an activity entity located at (tx, ty).
     *
     * @param {number} tx Tile X.
     * @param {number} ty Tile Y.
     * @returns {Object|null}
     */
    findEntityAtTile(tx, ty) {
        return this.map.entities.find((ent) => ent.x === tx && ent.y === ty) || null;
    }

    /**
     * Check if tile (tx, ty) is inside bounds and not solid.
     *
     * @param {number} tx Tile X.
     * @param {number} ty Tile Y.
     * @returns {boolean}
     */
    isWalkableTile(tx, ty) {
        if (tx < 0 || ty < 0 || tx >= MAP_COLS || ty >= MAP_ROWS) {
            return false;
        }
        return !this.map.solid[ty][tx];
    }

    /**
     * Check if a pixel position for the player's hitbox is collision-free.
     *
     * @param {number} px Top-left X in pixels.
     * @param {number} py Top-left Y in pixels.
     * @returns {boolean}
     */
    canOccupy(px, py) {
        const margin = 10;
        const corners = [
            {x: px + margin, y: py + margin + 6},
            {x: px + TILE_SIZE - margin, y: py + margin + 6},
            {x: px + margin, y: py + TILE_SIZE - 4},
            {x: px + TILE_SIZE - margin, y: py + TILE_SIZE - 4},
        ];

        return corners.every((pt) => {
            const tx = Math.floor(pt.x / TILE_SIZE);
            const ty = Math.floor(pt.y / TILE_SIZE);
            return this.isWalkableTile(tx, ty);
        });
    }

    /**
     * Euclidean distance in pixels between player center and a tile center.
     *
     * @param {number} tx Tile X.
     * @param {number} ty Tile Y.
     * @returns {number}
     */
    distanceToTile(tx, ty) {
        const pcx = this.player.px + (TILE_SIZE / 2);
        const pcy = this.player.py + (TILE_SIZE / 2);
        const tcx = (tx * TILE_SIZE) + (TILE_SIZE / 2);
        const tcy = (ty * TILE_SIZE) + (TILE_SIZE / 2);
        return Math.hypot(pcx - tcx, pcy - tcy);
    }

    /**
     * Start the animation loop.
     */
    start() {
        this.lastFrameTime = performance.now();
        const tick = (now) => {
            const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
            this.lastFrameTime = now;
            this.update(dt, now);
            renderScene(this.ctx, this.sheets, {
                map: this.map,
                player: this.player,
                hoveredEntity: this.hoveredEntity,
                nearbyEntity: this.nearbyEntity,
                targetTile: this.targetTile,
                strings: this.strings,
                transitionAlpha: this.transitionAlpha,
            }, now);
            this.rafId = window.requestAnimationFrame(tick);
        };
        this.rafId = window.requestAnimationFrame(tick);
    }

    /**
     * Update movement, collisions, proximity detection, and portals.
     *
     * @param {number} dt Delta time in seconds.
     * @param {number} now Current timestamp in ms.
     */
    update(dt, now) {
        if (this.transitionAlpha > 0) {
            this.transitionAlpha = Math.max(0, this.transitionAlpha - (dt * 4.5));
        }

        if (this.paused) {
            return;
        }

        if (!this.map.section.available) {
            if (this.lastPrompt !== null) {
                this.lastPrompt = null;
                if (this.onPromptChange) {
                    this.onPromptChange(null);
                }
            }
            return;
        }

        let vx = 0;
        let vy = 0;

        if (this.keys.has('w') || this.keys.has('arrowup')) {
            vy -= 1;
        }
        if (this.keys.has('s') || this.keys.has('arrowdown')) {
            vy += 1;
        }
        if (this.keys.has('a') || this.keys.has('arrowleft')) {
            vx -= 1;
        }
        if (this.keys.has('d') || this.keys.has('arrowright')) {
            vx += 1;
        }

        if (vx !== 0 || vy !== 0) {
            const len = Math.hypot(vx, vy);
            vx /= len;
            vy /= len;
        } else if (this.targetTile) {
            const destX = this.targetTile.x * TILE_SIZE;
            const destY = this.targetTile.y * TILE_SIZE;
            const dx = destX - this.player.px;
            const dy = destY - this.player.py;
            const dist = Math.hypot(dx, dy);

            if (this.pendingInteract && dist <= INTERACT_DISTANCE * 0.85) {
                const activity = this.pendingInteract.activity;
                this.pendingInteract = null;
                this.targetTile = null;
                this.onInteract(activity);
            } else if (dist < 4) {
                this.player.px = destX;
                this.player.py = destY;
                this.targetTile = null;
            } else {
                vx = dx / dist;
                vy = dy / dist;
            }
        }

        this.player.moving = (vx !== 0 || vy !== 0);
        if (vx < -0.1) {
            this.player.facing = 'left';
        } else if (vx > 0.1) {
            this.player.facing = 'right';
        }

        if (this.player.moving) {
            const nextX = this.player.px + (vx * PLAYER_SPEED * dt);
            const nextY = this.player.py + (vy * PLAYER_SPEED * dt);
            let moved = false;

            if (this.canOccupy(nextX, this.player.py)) {
                this.player.px = nextX;
                moved = true;
            }
            if (this.canOccupy(this.player.px, nextY)) {
                this.player.py = nextY;
                moved = true;
            }

            // Stop click-to-move if blocked by an obstacle.
            if (!moved && this.targetTile) {
                this.targetTile = null;
                this.pendingInteract = null;
            }
        }

        // Check nearby interactive activity.
        let closest = null;
        let closestDist = INTERACT_DISTANCE;
        this.map.entities.forEach((entity) => {
            const d = this.distanceToTile(entity.x, entity.y);
            if (d < closestDist) {
                closestDist = d;
                closest = entity;
            }
        });
        this.nearbyEntity = closest;

        let promptText = null;
        if (closest) {
            promptText = `${closest.activity.name} [E]`;
        } else if (this.map.entities.length === 0) {
            promptText = this.strings.nosectionactivities;
        }
        if (promptText !== this.lastPrompt) {
            this.lastPrompt = promptText;
            if (this.onPromptChange) {
                this.onPromptChange(promptText);
            }
        }

        // Check portal transitions.
        if (now >= this.portalCooldownUntil) {
            const portal = this.map.portals.find((p) => this.distanceToTile(p.x, p.y) < TILE_SIZE * 0.55);
            if (portal) {
                const entry = portal.direction === 'next' ? 'fromLeft' : 'fromRight';
                this.loadSection(portal.targetIndex, entry);
            }
        }
    }
}
