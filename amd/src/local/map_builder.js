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
 * Procedural deterministic map builder for Moodle course sections.
 *
 * Builds a 20x12 walkable RPG room for each section, placing biome scenery,
 * navigation portals (previous/next section), and Moodle activity NPCs/objects.
 *
 * @module     format_rpg/local/map_builder
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {TILES, getActivitySprite} from 'format_rpg/local/sprites';

export const MAP_COLS = 20;
export const MAP_ROWS = 12;

/**
 * Deterministic pseudo-random helper in [0, 1) seeded by coordinates and section number.
 *
 * @param {number} x Tile X.
 * @param {number} y Tile Y.
 * @param {number} seed Section seed.
 * @returns {number}
 */
const hash = (x, y, seed) => {
    const n = Math.sin((x * 12.9898) + (y * 78.233) + (seed * 37.719)) * 43758.5453;
    return n - Math.floor(n);
};

/**
 * Compute well-spaced walkable tile slots for activities inside the 20x12 map.
 *
 * @param {number} count Number of activities.
 * @returns {Array<{x: number, y: number}>}
 */
const computeActivitySlots = (count) => {
    if (count <= 0) {
        return [];
    }

    // Walkable interior rows that stay clear of top decor (rows 0-2), center road (row 6), and bottom wall (row 11).
    const candidateRows = count <= 5 ? [4] : (count <= 12 ? [4, 8] : [3, 5, 8, 9]);
    const minX = 4;
    const maxX = MAP_COLS - 5; // 15
    const slots = [];
    const perRow = Math.ceil(count / candidateRows.length);

    let placed = 0;
    for (let r = 0; r < candidateRows.length && placed < count; r++) {
        const remaining = count - placed;
        const rowCount = Math.min(perRow, remaining);
        const span = maxX - minX;

        for (let i = 0; i < rowCount; i++) {
            const x = rowCount === 1
                ? Math.round((minX + maxX) / 2)
                : Math.round(minX + ((span * i) / (rowCount - 1)));
            slots.push({x, y: candidateRows[r]});
            placed++;
        }
    }

    return slots;
};

/**
 * Populate a Town biome grid (Kenney Tiny Town).
 *
 * @param {Array} ground 2D ground tile array.
 * @param {Array} decor 2D overlay/decor tile array.
 * @param {Array} solid 2D boolean collision array.
 * @param {number} seed Section number seed.
 */
const buildTownTerrain = (ground, decor, solid, seed) => {
    for (let y = 0; y < MAP_ROWS; y++) {
        for (let x = 0; x < MAP_COLS; x++) {
            const r = hash(x, y, seed);
            if (r < 0.1) {
                ground[y][x] = TILES.GRASS_FLOWER;
            } else if (r < 0.25) {
                ground[y][x] = TILES.GRASS_TUFT;
            } else {
                ground[y][x] = TILES.GRASS_PLAIN;
            }
        }
    }

    // Main horizontal dirt road across row 6.
    for (let x = 1; x < MAP_COLS - 1; x++) {
        ground[6][x] = hash(x, 6, seed) < 0.2 ? TILES.DIRT_ALT : TILES.DIRT_PLAIN;
    }

    // Outer perimeter border (trees & fences).
    for (let x = 0; x < MAP_COLS; x++) {
        decor[0][x] = (x % 3 === 0) ? TILES.TREE_AUTUMN_TOP : TILES.TREE_GREEN_TOP;
        decor[1][x] = (x % 3 === 0) ? TILES.TREE_AUTUMN_BASE : TILES.TREE_GREEN_BASE;
        solid[0][x] = true;
        solid[1][x] = true;

        decor[MAP_ROWS - 1][x] = TILES.FENCE_H;
        solid[MAP_ROWS - 1][x] = true;
    }

    for (let y = 2; y < MAP_ROWS - 1; y++) {
        decor[y][0] = TILES.FENCE_V;
        decor[y][MAP_COLS - 1] = TILES.FENCE_V;
        solid[y][0] = true;
        solid[y][MAP_COLS - 1] = true;
    }

    // Two cozy village cottages along the north side (rows 1-2, non-blocking below row 2).
    const placeCottage = (startX, redRoof) => {
        decor[1][startX] = redRoof ? TILES.HOUSE_RED_ROOF_L : TILES.HOUSE_BLUE_ROOF_L;
        decor[1][startX + 1] = redRoof ? TILES.HOUSE_RED_ROOF_M : TILES.HOUSE_BLUE_ROOF_M;
        decor[1][startX + 2] = redRoof ? TILES.HOUSE_RED_ROOF_R : TILES.HOUSE_BLUE_ROOF_R;
        decor[2][startX] = redRoof ? TILES.HOUSE_WALL_STONE_WIN : TILES.HOUSE_WALL_WIN;
        decor[2][startX + 1] = redRoof ? TILES.HOUSE_WALL_STONE_DOOR : TILES.HOUSE_WALL_DOOR;
        decor[2][startX + 2] = redRoof ? TILES.HOUSE_WALL_STONE_WIN : TILES.HOUSE_WALL_WIN;
        for (let dx = 0; dx < 3; dx++) {
            solid[1][startX + dx] = true;
            solid[2][startX + dx] = true;
        }
    };
    placeCottage(3, false);
    placeCottage(14, true);

    // Decorative well and bushes in safe corners.
    decor[9][2] = TILES.WELL_TOP;
    decor[10][2] = TILES.WELL_BASE;
    solid[9][2] = true;
    solid[10][2] = true;

    decor[10][17] = TILES.BUSH;
    solid[10][17] = true;
    decor[10][16] = TILES.MUSHROOM;
    decor[3][9] = TILES.MUSHROOM;
};

/**
 * Populate a Dungeon biome grid (Kenney Tiny Dungeon).
 *
 * @param {Array} ground 2D ground tile array.
 * @param {Array} decor 2D overlay/decor tile array.
 * @param {Array} solid 2D boolean collision array.
 * @param {number} seed Section number seed.
 */
const buildDungeonTerrain = (ground, decor, solid, seed) => {
    for (let y = 0; y < MAP_ROWS; y++) {
        for (let x = 0; x < MAP_COLS; x++) {
            const r = hash(x, y, seed);
            if (r < 0.14) {
                ground[y][x] = TILES.DUNGEON_FLOOR_PEBBLE;
            } else if (r < 0.24) {
                ground[y][x] = TILES.DUNGEON_FLOOR_STONE;
            } else {
                ground[y][x] = TILES.DUNGEON_FLOOR;
            }
        }
    }

    // Perimeter brick walls.
    for (let x = 0; x < MAP_COLS; x++) {
        decor[0][x] = TILES.DUNGEON_VOID;
        decor[1][x] = (x === 5 || x === 14) ? TILES.DUNGEON_WALL_BANNER :
            ((x === 9 || x === 10) ? TILES.DUNGEON_WALL_BARS : TILES.DUNGEON_WALL);
        solid[0][x] = true;
        solid[1][x] = true;

        decor[MAP_ROWS - 1][x] = TILES.DUNGEON_WALL;
        solid[MAP_ROWS - 1][x] = true;
    }

    for (let y = 2; y < MAP_ROWS - 1; y++) {
        decor[y][0] = TILES.DUNGEON_WALL;
        decor[y][MAP_COLS - 1] = TILES.DUNGEON_WALL;
        solid[y][0] = true;
        solid[y][MAP_COLS - 1] = true;
    }

    // Decorative barrels and table in corners.
    decor[2][2] = TILES.DUNGEON_BARREL;
    solid[2][2] = true;
    decor[2][17] = TILES.DUNGEON_BARREL;
    solid[2][17] = true;
    decor[10][2] = TILES.DUNGEON_TABLE;
    solid[10][2] = true;
    decor[10][17] = TILES.DUNGEON_BARREL;
    solid[10][17] = true;
};

/**
 * Build a complete playable map object for the given section index.
 *
 * @param {Array} sections All visible sections from Moodle.
 * @param {number} sectionIndex Index in sections array.
 * @returns {Object} Built map structure.
 */
export const buildSectionMap = (sections, sectionIndex) => {
    const section = sections[sectionIndex];
    const ground = Array.from({length: MAP_ROWS}, () => new Array(MAP_COLS).fill(null));
    const decor = Array.from({length: MAP_ROWS}, () => new Array(MAP_COLS).fill(null));
    const solid = Array.from({length: MAP_ROWS}, () => new Array(MAP_COLS).fill(false));

    if (section.biome === 'dungeon') {
        buildDungeonTerrain(ground, decor, solid, section.num);
    } else {
        buildTownTerrain(ground, decor, solid, section.num);
    }

    const portalTile = section.biome === 'dungeon' ? TILES.DUNGEON_PORTAL : TILES.STONE_PAD;
    const portals = [];

    if (sectionIndex > 0) {
        const prev = sections[sectionIndex - 1];
        ground[6][1] = portalTile;
        portals.push({
            direction: 'prev',
            x: 1,
            y: 6,
            targetIndex: sectionIndex - 1,
            label: prev.name,
            locked: !prev.available,
        });
    }

    if (sectionIndex < sections.length - 1) {
        const next = sections[sectionIndex + 1];
        ground[6][MAP_COLS - 2] = portalTile;
        portals.push({
            direction: 'next',
            x: MAP_COLS - 2,
            y: 6,
            targetIndex: sectionIndex + 1,
            label: next.name,
            locked: !next.available,
        });
    }

    // Place activities on walkable interior slots.
    const slots = computeActivitySlots(section.activities.length);
    const entities = section.activities.map((activity, idx) => {
        const slot = slots[idx];
        // Ensure no decor sits under an entity.
        decor[slot.y][slot.x] = null;
        solid[slot.y][slot.x] = false;
        return {
            x: slot.x,
            y: slot.y,
            sprite: getActivitySprite(activity.modname, activity.status),
            activity,
        };
    });

    return {
        section,
        sectionIndex,
        cols: MAP_COLS,
        rows: MAP_ROWS,
        ground,
        decor,
        solid,
        portals,
        entities,
        spawn: {
            center: {x: 3, y: 6},
            fromLeft: {x: 2, y: 6},
            fromRight: {x: MAP_COLS - 3, y: 6},
        },
    };
};
