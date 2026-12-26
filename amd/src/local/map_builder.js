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
 * Supports 3 distinct architectural archetypes per biome (Town & Dungeon),
 * organic paths connecting portals and activities, and contextual decorative props.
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
 * Place a 3x2 village cottage safely on the map.
 *
 * @param {Array} decor Decor grid.
 * @param {Array} solid Collision grid.
 * @param {number} startX Leftmost tile X.
 * @param {number} topY Roof tile Y.
 * @param {boolean} redRoof Use red roof variant.
 */
const placeCottage = (decor, solid, startX, topY, redRoof) => {
    decor[topY][startX] = redRoof ? TILES.HOUSE_RED_ROOF_L : TILES.HOUSE_BLUE_ROOF_L;
    decor[topY][startX + 1] = redRoof ? TILES.HOUSE_RED_ROOF_M : TILES.HOUSE_BLUE_ROOF_M;
    decor[topY][startX + 2] = redRoof ? TILES.HOUSE_RED_ROOF_R : TILES.HOUSE_BLUE_ROOF_R;
    decor[topY + 1][startX] = redRoof ? TILES.HOUSE_WALL_STONE_WIN : TILES.HOUSE_WALL_WIN;
    decor[topY + 1][startX + 1] = redRoof ? TILES.HOUSE_WALL_STONE_DOOR : TILES.HOUSE_WALL_DOOR;
    decor[topY + 1][startX + 2] = redRoof ? TILES.HOUSE_WALL_STONE_WIN : TILES.HOUSE_WALL_WIN;
    for (let dx = 0; dx < 3; dx++) {
        solid[topY][startX + dx] = true;
        solid[topY + 1][startX + dx] = true;
    }
};

/**
 * Place a 1x2 tall tree safely on the map.
 *
 * @param {Array} decor Decor grid.
 * @param {Array} solid Collision grid.
 * @param {number} x Tile X.
 * @param {number} topY Top canopy tile Y.
 * @param {boolean} autumn Autumn palette.
 */
const placeTree = (decor, solid, x, topY, autumn = false) => {
    decor[topY][x] = autumn ? TILES.TREE_AUTUMN_TOP : TILES.TREE_GREEN_TOP;
    decor[topY + 1][x] = autumn ? TILES.TREE_AUTUMN_BASE : TILES.TREE_GREEN_BASE;
    solid[topY][x] = true;
    solid[topY + 1][x] = true;
};

/**
 * Paint a tile onto the ground grid if it is walkable and inside the interior.
 *
 * @param {Array} ground Ground grid.
 * @param {Array} solid Collision grid.
 * @param {number} x Tile X.
 * @param {number} y Tile Y.
 * @param {Object} tile Tile definition.
 */
const paintPathTile = (ground, solid, x, y, tile) => {
    if (x <= 0 || y <= 1 || x >= MAP_COLS - 1 || y >= MAP_ROWS - 1) {
        return;
    }
    if (!solid[y][x]) {
        ground[y][x] = tile;
    }
};

/**
 * Trace an organic Manhattan path between two coordinates without overwriting walls.
 *
 * @param {Array} ground Ground grid.
 * @param {Array} solid Collision grid.
 * @param {{x: number, y: number}} from Start point.
 * @param {{x: number, y: number}} to End point.
 * @param {Object} primaryTile Primary path tile.
 * @param {Object} altTile Alternate path tile.
 * @param {number} seed Seed for subtle texture variation.
 */
const carvePath = (ground, solid, from, to, primaryTile, altTile, seed) => {
    let cx = from.x;
    let cy = from.y;
    const stepX = to.x >= cx ? 1 : -1;
    const stepY = to.y >= cy ? 1 : -1;

    while (cx !== to.x) {
        paintPathTile(ground, solid, cx, cy, hash(cx, cy, seed) < 0.2 ? altTile : primaryTile);
        cx += stepX;
    }
    while (cy !== to.y) {
        paintPathTile(ground, solid, cx, cy, hash(cx, cy, seed) < 0.2 ? altTile : primaryTile);
        cy += stepY;
    }
    paintPathTile(ground, solid, to.x, to.y, primaryTile);
};

/**
 * Build one of 3 Town biome archetypes and return curated POI waypoints.
 *
 * @param {Array} ground Ground grid.
 * @param {Array} decor Decor grid.
 * @param {Array} solid Collision grid.
 * @param {number} seed Section number.
 * @returns {Array<{x: number, y: number}>} Curated activity waypoints.
 */
const buildTownArchetype = (ground, decor, solid, seed) => {
    // Lush grass base.
    for (let y = 0; y < MAP_ROWS; y++) {
        for (let x = 0; x < MAP_COLS; x++) {
            const r = hash(x, y, seed);
            if (r < 0.09) {
                ground[y][x] = TILES.GRASS_FLOWER;
            } else if (r < 0.24) {
                ground[y][x] = TILES.GRASS_TUFT;
            } else {
                ground[y][x] = TILES.GRASS_PLAIN;
            }
        }
    }

    // Perimeter trees & fences.
    for (let x = 0; x < MAP_COLS; x++) {
        placeTree(decor, solid, x, 0, (x + seed) % 3 === 0);
        decor[MAP_ROWS - 1][x] = TILES.FENCE_H;
        solid[MAP_ROWS - 1][x] = true;
    }
    for (let y = 2; y < MAP_ROWS - 1; y++) {
        decor[y][0] = TILES.FENCE_V;
        decor[y][MAP_COLS - 1] = TILES.FENCE_V;
        solid[y][0] = true;
        solid[y][MAP_COLS - 1] = true;
    }

    const variant = Math.abs(seed - 1) % 3;

    if (variant === 0) {
        // Archetype 0: Central Town Plaza with cobblestone square & central well.
        for (let y = 4; y <= 8; y++) {
            for (let x = 7; x <= 12; x++) {
                ground[y][x] = TILES.COURTYARD_FLOOR;
            }
        }
        decor[5][9] = TILES.WELL_TOP;
        decor[6][9] = TILES.WELL_BASE;
        solid[5][9] = true;
        solid[6][9] = true;

        placeCottage(decor, solid, 2, 1, false);
        placeCottage(decor, solid, 15, 1, true);

        decor[10][2] = TILES.BUSH;
        solid[10][2] = true;
        decor[10][3] = TILES.MUSHROOM;
        decor[10][17] = TILES.CART;
        solid[10][17] = true;
        decor[3][10] = TILES.SPROUT;

        return [
            {x: 6, y: 4}, {x: 13, y: 4}, {x: 6, y: 8}, {x: 13, y: 8},
            {x: 10, y: 3}, {x: 10, y: 9}, {x: 4, y: 5}, {x: 15, y: 5},
            {x: 4, y: 9}, {x: 15, y: 9}, {x: 8, y: 3}, {x: 12, y: 9},
        ];
    }

    if (variant === 1) {
        // Archetype 1: Winding Village with staggered cottages & fenced garden.
        placeCottage(decor, solid, 4, 2, true);
        placeCottage(decor, solid, 12, 7, false);
        placeCottage(decor, solid, 14, 1, false);

        // Decorative garden fence on lower-left.
        decor[9][4] = TILES.FENCE_H;
        decor[9][5] = TILES.FENCE_H;
        solid[9][4] = true;
        solid[9][5] = true;
        decor[10][5] = TILES.BEEHIVE;
        solid[10][5] = true;
        decor[3][10] = TILES.WELL_TOP;
        decor[4][10] = TILES.WELL_BASE;
        solid[3][10] = true;
        solid[4][10] = true;
        decor[10][16] = TILES.POT;
        decor[3][2] = TILES.BUSH;
        solid[3][2] = true;

        return [
            {x: 5, y: 5}, {x: 8, y: 4}, {x: 11, y: 6}, {x: 15, y: 4},
            {x: 8, y: 9}, {x: 13, y: 10}, {x: 3, y: 8}, {x: 16, y: 8},
            {x: 6, y: 7}, {x: 12, y: 3}, {x: 10, y: 9}, {x: 4, y: 6},
        ];
    }

    // Archetype 2: Forest Glade with wooded corners & cozy alcoves.
    const groveCoords = [
        [2, 2], [3, 2], [4, 2], [15, 2], [16, 2], [17, 2],
        [2, 8], [3, 9], [16, 8], [17, 9], [9, 2], [10, 2],
    ];
    groveCoords.forEach(([tx, ty], i) => {
        placeTree(decor, solid, tx, ty, i % 2 === 0);
    });

    decor[5][9] = TILES.BUSH;
    solid[5][9] = true;
    decor[5][10] = TILES.MUSHROOM;
    decor[9][6] = TILES.LOG;
    solid[9][6] = true;
    decor[9][13] = TILES.LOG;
    solid[9][13] = true;
    decor[4][6] = TILES.SPROUT;
    decor[4][13] = TILES.MUSHROOM;

    return [
        {x: 6, y: 4}, {x: 13, y: 4}, {x: 5, y: 8}, {x: 14, y: 8},
        {x: 8, y: 7}, {x: 11, y: 7}, {x: 7, y: 3}, {x: 12, y: 3},
        {x: 9, y: 9}, {x: 11, y: 9}, {x: 4, y: 5}, {x: 15, y: 5},
    ];
};

/**
 * Build one of 3 Dungeon biome archetypes and return curated POI waypoints.
 *
 * @param {Array} ground Ground grid.
 * @param {Array} decor Decor grid.
 * @param {Array} solid Collision grid.
 * @param {number} seed Section number.
 * @returns {Array<{x: number, y: number}>} Curated activity waypoints.
 */
const buildDungeonArchetype = (ground, decor, solid, seed) => {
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

    const variant = Math.abs(seed - 1) % 3;

    if (variant === 0) {
        // Archetype 0: Pillared Hall with symmetrical columns and side alcoves.
        const pillars = [
            [6, 4], [13, 4], [6, 8], [13, 8], [9, 3], [10, 3],
        ];
        pillars.forEach(([px, py]) => {
            decor[py][px] = TILES.DUNGEON_PILLAR;
            solid[py][px] = true;
        });
        decor[2][2] = TILES.DUNGEON_BARREL;
        solid[2][2] = true;
        decor[2][17] = TILES.DUNGEON_BARREL;
        solid[2][17] = true;
        decor[10][9] = TILES.DUNGEON_TABLE;
        solid[10][9] = true;
        decor[10][10] = TILES.DUNGEON_STOOL;

        return [
            {x: 4, y: 4}, {x: 9, y: 5}, {x: 15, y: 4}, {x: 4, y: 8},
            {x: 10, y: 8}, {x: 15, y: 8}, {x: 8, y: 4}, {x: 11, y: 4},
            {x: 7, y: 9}, {x: 12, y: 9}, {x: 4, y: 6}, {x: 15, y: 6},
        ];
    }

    if (variant === 1) {
        // Archetype 1: Connected Chambers with two partial divider walls & wide doorways.
        const wallTiles = [
            [7, 2], [7, 3], [7, 4], [7, 8], [7, 9], [7, 10],
            [12, 2], [12, 3], [12, 4], [12, 8], [12, 9], [12, 10],
        ];
        wallTiles.forEach(([wx, wy]) => {
            decor[wy][wx] = TILES.DUNGEON_WALL;
            solid[wy][wx] = true;
        });

        decor[2][2] = TILES.DUNGEON_BARREL;
        solid[2][2] = true;
        decor[10][2] = TILES.DUNGEON_TABLE;
        solid[10][2] = true;
        decor[2][17] = TILES.DUNGEON_ANVIL;
        solid[2][17] = true;
        decor[10][17] = TILES.DUNGEON_BARREL;
        solid[10][17] = true;

        return [
            {x: 4, y: 4}, {x: 9, y: 4}, {x: 15, y: 4}, {x: 4, y: 8},
            {x: 10, y: 8}, {x: 15, y: 8}, {x: 9, y: 6}, {x: 5, y: 9},
            {x: 14, y: 9}, {x: 5, y: 3}, {x: 14, y: 3}, {x: 10, y: 3},
        ];
    }

    // Archetype 2: Guardian Arena with central stone sanctum & iron fences.
    for (let y = 4; y <= 8; y++) {
        for (let x = 6; x <= 13; x++) {
            ground[y][x] = TILES.DUNGEON_FLOOR_STONE;
        }
    }
    const fences = [
        [6, 3], [7, 3], [12, 3], [13, 3],
        [6, 9], [7, 9], [12, 9], [13, 9],
    ];
    fences.forEach(([fx, fy]) => {
        decor[fy][fx] = TILES.DUNGEON_FENCE;
        solid[fy][fx] = true;
    });
    decor[3][9] = TILES.DUNGEON_MONOLITH;
    solid[3][9] = true;
    decor[3][10] = TILES.DUNGEON_MONOLITH;
    solid[3][10] = true;
    decor[10][3] = TILES.DUNGEON_BARREL;
    solid[10][3] = true;
    decor[10][16] = TILES.DUNGEON_BARREL;
    solid[10][16] = true;

    return [
        {x: 9, y: 6}, {x: 7, y: 5}, {x: 12, y: 5}, {x: 7, y: 7},
        {x: 12, y: 7}, {x: 4, y: 4}, {x: 15, y: 4}, {x: 4, y: 8},
        {x: 15, y: 8}, {x: 10, y: 8}, {x: 9, y: 4}, {x: 10, y: 10},
    ];
};

/**
 * Pick a contextual non-blocking decorative prop to place adjacent to an activity.
 *
 * @param {string} modname Moodle module name.
 * @param {string} biome Biome identifier.
 * @returns {Object|null}
 */
const getContextProp = (modname, biome) => {
    if (biome === 'dungeon') {
        switch (modname) {
            case 'quiz':
                return TILES.DUNGEON_MONOLITH;
            case 'assign':
                return TILES.DUNGEON_ANVIL;
            case 'forum':
                return TILES.DUNGEON_STOOL;
            case 'page':
            case 'book':
            case 'resource':
            case 'folder':
                return TILES.DUNGEON_TABLE;
            default:
                return null;
        }
    }

    switch (modname) {
        case 'quiz':
            return TILES.TARGET;
        case 'assign':
            return TILES.POT;
        case 'forum':
            return TILES.LOG;
        case 'page':
        case 'book':
        case 'resource':
        case 'folder':
            return TILES.SIGNPOST;
        default:
            return null;
    }
};

/**
 * Resolve enough unique walkable slots for all activities, starting from curated POIs.
 *
 * @param {Array<{x: number, y: number}>} curated Curated archetype waypoints.
 * @param {Array} solid Collision grid.
 * @param {number} count Needed slot count.
 * @returns {Array<{x: number, y: number}>}
 */
const resolveActivitySlots = (curated, solid, count) => {
    const used = new Set(['1,6', `${MAP_COLS - 2},6`, '2,6', '3,6', `${MAP_COLS - 3},6`]);
    const slots = [];

    for (const pt of curated) {
        if (slots.length >= count) {
            break;
        }
        const key = `${pt.x},${pt.y}`;
        if (!solid[pt.y][pt.x] && !used.has(key)) {
            slots.push(pt);
            used.add(key);
        }
    }

    // Fallback scan for sections with more than 12 activities.
    for (let y = 3; y <= MAP_ROWS - 3 && slots.length < count; y += 2) {
        for (let x = 3; x <= MAP_COLS - 4 && slots.length < count; x += 2) {
            const key = `${x},${y}`;
            if (!solid[y][x] && !used.has(key)) {
                slots.push({x, y});
                used.add(key);
            }
        }
    }

    return slots;
};

/**
 * Hydrate a custom teacher-saved map while syncing live Moodle activities and portals.
 *
 * @param {Array} sections All visible sections from Moodle.
 * @param {number} sectionIndex Index in sections array.
 * @returns {Object} Built map structure.
 */
const hydrateCustomMap = (sections, sectionIndex) => {
    const section = sections[sectionIndex];
    const custom = section.custommap;

    const ground = Array.from({length: MAP_ROWS}, (_, y) =>
        Array.from({length: MAP_COLS}, (__, x) => (custom.ground && custom.ground[y] && custom.ground[y][x]) || null)
    );
    const decor = Array.from({length: MAP_ROWS}, (_, y) =>
        Array.from({length: MAP_COLS}, (__, x) => (custom.decor && custom.decor[y] && custom.decor[y][x]) || null)
    );
    const solid = Array.from({length: MAP_ROWS}, (_, y) =>
        Array.from({length: MAP_COLS}, (__, x) => Boolean(custom.solid && custom.solid[y] && custom.solid[y][x]))
    );

    const portals = [];
    if (sectionIndex > 0) {
        const prev = sections[sectionIndex - 1];
        const pos = (custom.portals && custom.portals.prev) || {x: 1, y: 6};
        portals.push({
            direction: 'prev',
            x: pos.x,
            y: pos.y,
            targetIndex: sectionIndex - 1,
            label: prev.name,
            locked: !prev.available,
        });
    }
    if (sectionIndex < sections.length - 1) {
        const next = sections[sectionIndex + 1];
        const pos = (custom.portals && custom.portals.next) || {x: MAP_COLS - 2, y: 6};
        portals.push({
            direction: 'next',
            x: pos.x,
            y: pos.y,
            targetIndex: sectionIndex + 1,
            label: next.name,
            locked: !next.available,
        });
    }

    const used = new Set(portals.map((p) => `${p.x},${p.y}`));
    const spawnCenter = custom.spawn || {x: 3, y: 6};
    used.add(`${spawnCenter.x},${spawnCenter.y}`);

    const savedActs = custom.activities || {};
    const entities = [];
    const unplaced = [];

    section.activities.forEach((activity) => {
        const saved = savedActs[String(activity.id)];
        if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
            used.add(`${saved.x},${saved.y}`);
            entities.push({
                x: saved.x,
                y: saved.y,
                sprite: saved.sprite || getActivitySprite(activity.modname, activity.status),
                customSprite: saved.sprite || null,
                activity,
            });
        } else {
            unplaced.push(activity);
        }
    });

    // Place any newly added Moodle activities on free walkable tiles.
    unplaced.forEach((activity) => {
        let placed = false;
        for (let y = 2; y < MAP_ROWS - 1 && !placed; y++) {
            for (let x = 2; x < MAP_COLS - 2 && !placed; x++) {
                const key = `${x},${y}`;
                if (!solid[y][x] && !used.has(key)) {
                    used.add(key);
                    entities.push({
                        x,
                        y,
                        sprite: getActivitySprite(activity.modname, activity.status),
                        customSprite: null,
                        activity,
                    });
                    placed = true;
                }
            }
        }
    });

    const prevPortal = portals.find((p) => p.direction === 'prev');
    const nextPortal = portals.find((p) => p.direction === 'next');
    const clampX = (x) => Math.max(1, Math.min(MAP_COLS - 2, x));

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
            center: {x: spawnCenter.x, y: spawnCenter.y},
            fromLeft: prevPortal ? {x: clampX(prevPortal.x + 1), y: prevPortal.y} : {x: spawnCenter.x, y: spawnCenter.y},
            fromRight: nextPortal ? {x: clampX(nextPortal.x - 1), y: nextPortal.y} : {x: spawnCenter.x, y: spawnCenter.y},
        },
    };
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
    if (section.custommap && section.custommap.ground) {
        return hydrateCustomMap(sections, sectionIndex);
    }

    const ground = Array.from({length: MAP_ROWS}, () => new Array(MAP_COLS).fill(null));
    const decor = Array.from({length: MAP_ROWS}, () => new Array(MAP_COLS).fill(null));
    const solid = Array.from({length: MAP_ROWS}, () => new Array(MAP_COLS).fill(false));

    const curated = section.biome === 'dungeon'
        ? buildDungeonArchetype(ground, decor, solid, section.num)
        : buildTownArchetype(ground, decor, solid, section.num);

    // Guarantee portal & spawn corridor tiles are clear.
    const guaranteedClear = [
        [1, 6], [2, 6], [3, 6],
        [MAP_COLS - 2, 6], [MAP_COLS - 3, 6],
    ];
    guaranteedClear.forEach(([cx, cy]) => {
        decor[cy][cx] = null;
        solid[cy][cx] = false;
    });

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

    // Place activities on curated walkable slots.
    const slots = resolveActivitySlots(curated, solid, section.activities.length);
    const entityKeys = new Set(slots.map((s) => `${s.x},${s.y}`));
    const entities = section.activities.map((activity, idx) => {
        const slot = slots[idx];
        decor[slot.y][slot.x] = null;
        solid[slot.y][slot.x] = false;
        return {
            x: slot.x,
            y: slot.y,
            sprite: getActivitySprite(activity.modname, activity.status),
            activity,
        };
    });

    // Carve organic paths connecting West entry -> activities (left-to-right order) -> East exit.
    const pathPrimary = section.biome === 'dungeon' ? TILES.DUNGEON_FLOOR_STONE : TILES.DIRT_PLAIN;
    const pathAlt = section.biome === 'dungeon' ? TILES.DUNGEON_FLOOR_PEBBLE : TILES.DIRT_ALT;
    const orderedStops = [
        {x: 2, y: 6},
        ...[...slots].sort((a, b) => a.x - b.x || a.y - b.y),
        {x: MAP_COLS - 3, y: 6},
    ];
    for (let i = 0; i < orderedStops.length - 1; i++) {
        carvePath(ground, solid, orderedStops[i], orderedStops[i + 1], pathPrimary, pathAlt, section.num + i);
    }

    // Re-apply portal tiles on top of carved paths.
    portals.forEach((p) => {
        ground[p.y][p.x] = portalTile;
    });

    // Place a subtle contextual decorative prop next to each activity where space is free.
    entities.forEach((ent) => {
        const prop = getContextProp(ent.activity.modname, section.biome);
        if (!prop) {
            return;
        }
        const candidates = [
            {x: ent.x - 1, y: ent.y},
            {x: ent.x + 1, y: ent.y},
        ];
        for (const c of candidates) {
            const key = `${c.x},${c.y}`;
            const isPortalRow = c.y === 6 && (c.x <= 3 || c.x >= MAP_COLS - 4);
            if (c.x > 1 && c.x < MAP_COLS - 2 && !isPortalRow && !solid[c.y][c.x] && !decor[c.y][c.x] && !entityKeys.has(key)) {
                decor[c.y][c.x] = prop;
                break;
            }
        }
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
