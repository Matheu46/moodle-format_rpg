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
 * Canvas 2D pixel-art renderer for format_rpg.
 *
 * @module     format_rpg/local/renderer
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {SRC_TILE_SIZE, TILE_SIZE, TILES} from 'format_rpg/local/sprites';

/**
 * Draw a single tile from one of the loaded Kenney spritesheets.
 *
 * @param {CanvasRenderingContext2D} ctx Canvas context.
 * @param {Object} sheets Loaded Image map ({town, dungeon}).
 * @param {{sheet: string, col: number, row: number}|null} tile Tile spec.
 * @param {number} dx Destination X in pixels.
 * @param {number} dy Destination Y in pixels.
 * @param {boolean} flipX Whether to mirror horizontally.
 */
const drawTile = (ctx, sheets, tile, dx, dy, flipX = false) => {
    if (!tile) {
        return;
    }
    const img = sheets[tile.sheet];
    if (!img || !img.complete) {
        return;
    }

    const sx = tile.col * SRC_TILE_SIZE;
    const sy = tile.row * SRC_TILE_SIZE;

    if (flipX) {
        ctx.save();
        ctx.translate(dx + TILE_SIZE, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(img, sx, sy, SRC_TILE_SIZE, SRC_TILE_SIZE, 0, 0, TILE_SIZE, TILE_SIZE);
        ctx.restore();
    } else {
        ctx.drawImage(img, sx, sy, SRC_TILE_SIZE, SRC_TILE_SIZE, dx, dy, TILE_SIZE, TILE_SIZE);
    }
};

/**
 * Draw a rounded pill label centered above a coordinate.
 *
 * @param {CanvasRenderingContext2D} ctx Canvas context.
 * @param {string} text Label text.
 * @param {number} cx Center X in pixels.
 * @param {number} cy Bottom Y in pixels.
 * @param {number} maxWidth Canvas width for clamping.
 */
const drawLabel = (ctx, text, cx, cy, maxWidth) => {
    const clipped = text.length > 26 ? text.slice(0, 25) + '…' : text;
    ctx.save();
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    const textWidth = ctx.measureText(clipped).width;
    const padX = 8;
    const boxW = textWidth + (padX * 2);
    const boxH = 22;
    const clampedX = Math.max(6, Math.min(maxWidth - boxW - 6, cx - (boxW / 2)));
    const boxY = Math.max(4, cy - boxH);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.beginPath();
    ctx.roundRect(clampedX, boxY, boxW, boxH, 6);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clipped, clampedX + (boxW / 2), boxY + (boxH / 2) + 0.5);
    ctx.restore();
};

/**
 * Draw a status badge above an activity NPC (completed, available, locked).
 *
 * @param {CanvasRenderingContext2D} ctx Canvas context.
 * @param {string} status Activity status.
 * @param {number} cx Center X in pixels.
 * @param {number} cy Center Y in pixels.
 */
const drawStatusBadge = (ctx, status, cx, cy) => {
    ctx.save();
    const radius = 9;
    let bg = '#f59e0b';
    let glyph = '!';

    if (status === 'completed') {
        bg = '#16a34a';
        glyph = '✓';
    } else if (status === 'locked') {
        bg = '#64748b';
        glyph = '×';
    }

    ctx.fillStyle = bg;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, cx, cy + 0.5);
    ctx.restore();
};

/**
 * Draw lightweight deterministic ambient particles (fireflies in town, dust/embers in dungeon).
 *
 * @param {CanvasRenderingContext2D} ctx Canvas context.
 * @param {string} biome Current biome ('town'|'dungeon').
 * @param {number} width Canvas width.
 * @param {number} height Canvas height.
 * @param {number} now Timestamp in ms.
 */
const drawAmbientParticles = (ctx, biome, width, height, now) => {
    const count = 14;
    ctx.save();
    for (let i = 0; i < count; i++) {
        const seed = i * 97.31;
        const t = now / 1000;
        const x = ((seed * 13.7 + t * (8 + (i % 5) * 3)) % width + width) % width;
        const baseY = ((seed * 7.3) % (height - 80)) + 40;
        const y = baseY + Math.sin((t * 1.4) + i) * 14;
        const alpha = 0.25 + (0.35 * (0.5 + 0.5 * Math.sin((t * 2.2) + i * 1.7)));

        ctx.fillStyle = biome === 'dungeon'
            ? `rgba(251, 191, 36, ${alpha.toFixed(2)})`
            : `rgba(254, 249, 195, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(x), Math.round(y), 4, 4);
    }
    ctx.restore();
};

/**
 * Render the full RPG scene for the current frame.
 *
 * @param {CanvasRenderingContext2D} ctx Canvas context.
 * @param {Object} sheets Loaded spritesheets.
 * @param {Object} state Game state snapshot.
 * @param {number} now Timestamp in ms.
 */
export const renderScene = (ctx, sheets, state, now) => {
    const {map, player, hoveredEntity, nearbyEntity, targetTile, strings, transitionAlpha} = state;
    const width = map.cols * TILE_SIZE;
    const height = map.rows * TILE_SIZE;

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);

    // 1. Ground and static decor layers.
    for (let y = 0; y < map.rows; y++) {
        for (let x = 0; x < map.cols; x++) {
            const px = x * TILE_SIZE;
            const py = y * TILE_SIZE;
            drawTile(ctx, sheets, map.ground[y][x], px, py);
            if (map.decor[y][x]) {
                drawTile(ctx, sheets, map.decor[y][x], px, py);
            }
        }
    }

    // 2. Click-to-move destination indicator.
    if (targetTile) {
        const pulse = 0.5 + (0.3 * Math.sin(now / 180));
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.strokeRect(
            (targetTile.x * TILE_SIZE) + 6,
            (targetTile.y * TILE_SIZE) + 6,
            TILE_SIZE - 12,
            TILE_SIZE - 12
        );
        ctx.restore();
    }

    // 3. Portals with pulsing glow and directional arrows.
    const portalPulse = 0.55 + (0.35 * Math.sin(now / 260));
    map.portals.forEach((portal) => {
        const cx = (portal.x * TILE_SIZE) + (TILE_SIZE / 2);
        const cy = (portal.y * TILE_SIZE) + (TILE_SIZE / 2);

        ctx.save();
        ctx.strokeStyle = portal.locked
            ? `rgba(148, 163, 184, ${portalPulse.toFixed(2)})`
            : `rgba(56, 189, 248, ${portalPulse.toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, (TILE_SIZE * 0.42), 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(portal.direction === 'prev' ? '←' : '→', cx, cy);
        ctx.restore();
    });

    // 4. Activity NPCs / objects with subtle idle bobbing and status badges.
    map.entities.forEach((entity, idx) => {
        const px = entity.x * TILE_SIZE;
        const bob = Math.sin((now / 320) + (idx * 1.1)) * 2;
        const py = (entity.y * TILE_SIZE) + bob;

        // Ground shadow.
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.ellipse(px + (TILE_SIZE / 2), (entity.y * TILE_SIZE) + TILE_SIZE - 6, 14, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Highlight ring if hovered or nearby.
        if (entity === hoveredEntity || entity === nearbyEntity) {
            ctx.save();
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(px + (TILE_SIZE / 2), (entity.y * TILE_SIZE) + (TILE_SIZE / 2), TILE_SIZE * 0.48, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        // Face towards player when nearby.
        const entityCenterX = px + (TILE_SIZE / 2);
        const playerCenterX = player.px + (TILE_SIZE / 2);
        const entityCenterY = (entity.y * TILE_SIZE) + (TILE_SIZE / 2);
        const playerCenterY = player.py + (TILE_SIZE / 2);
        const nearDist = Math.hypot(playerCenterX - entityCenterX, playerCenterY - entityCenterY);
        const faceLeft = nearDist < (TILE_SIZE * 3) && playerCenterX < entityCenterX;

        drawTile(ctx, sheets, entity.sprite, px, py, faceLeft);
        drawStatusBadge(ctx, entity.activity.status, px + TILE_SIZE - 8, (entity.y * TILE_SIZE) + 8);
    });

    // 5. Player hero sprite.
    const walkBob = player.moving ? Math.abs(Math.sin(now / 95)) * -5 : 0;
    const playerPx = player.px;
    const playerPy = player.py + walkBob;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(player.px + (TILE_SIZE / 2), player.py + TILE_SIZE - 5, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawTile(ctx, sheets, TILES.HERO, playerPx, playerPy, player.facing === 'left');

    // 5b. Ambient atmosphere (particles + subtle dungeon vignette).
    drawAmbientParticles(ctx, map.section.biome, width, height, now);
    if (map.section.biome === 'dungeon') {
        ctx.save();
        const grad = ctx.createRadialGradient(
            width / 2, height / 2, height * 0.35,
            width / 2, height / 2, width * 0.65
        );
        grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(1, 'rgba(10, 12, 20, 0.35)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }

    // 6. Floating label for hovered or nearby activity.
    const focusEntity = hoveredEntity || nearbyEntity;
    if (focusEntity) {
        drawLabel(
            ctx,
            focusEntity.activity.name,
            (focusEntity.x * TILE_SIZE) + (TILE_SIZE / 2),
            (focusEntity.y * TILE_SIZE) - 4,
            width
        );
    }

    // 7. Locked section overlay.
    if (!map.section.available) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const msg = map.section.availableinfo || strings.sectionlocked;
        ctx.fillText(msg, width / 2, height / 2);
        ctx.restore();
    }

    // 8. Smooth fade-in transition between areas.
    if (transitionAlpha > 0.01) {
        ctx.save();
        ctx.fillStyle = `rgba(15, 23, 42, ${transitionAlpha.toFixed(2)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }
};
