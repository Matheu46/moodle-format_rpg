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
 * Tile and sprite atlas coordinate mappings for Kenney Tiny Town & Tiny Dungeon (16x16).
 *
 * @module     format_rpg/local/sprites
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Native pixel size of each tile in Kenney Tiny Town / Tiny Dungeon packed sheets. */
export const SRC_TILE_SIZE = 16;

/** Logical rendered size per tile on the canvas (3x crisp pixel scaling). */
export const TILE_SIZE = 48;

/**
 * Named tile definitions: {sheet: 'town'|'dungeon', col, row}.
 */
export const TILES = {
    // Town ground & terrain.
    GRASS_PLAIN: {sheet: 'town', col: 0, row: 0},
    GRASS_TUFT: {sheet: 'town', col: 1, row: 0},
    GRASS_FLOWER: {sheet: 'town', col: 2, row: 0},
    DIRT_PLAIN: {sheet: 'town', col: 1, row: 2},
    DIRT_ALT: {sheet: 'town', col: 4, row: 3},
    STONE_PAD: {sheet: 'town', col: 7, row: 3},
    COURTYARD_FLOOR: {sheet: 'town', col: 1, row: 9},

    // Town obstacles & decor.
    TREE_GREEN_TOP: {sheet: 'town', col: 4, row: 0},
    TREE_GREEN_BASE: {sheet: 'town', col: 4, row: 1},
    TREE_AUTUMN_TOP: {sheet: 'town', col: 3, row: 0},
    TREE_AUTUMN_BASE: {sheet: 'town', col: 3, row: 1},
    SMALL_TREE_GREEN: {sheet: 'town', col: 4, row: 2},
    SMALL_TREE_AUTUMN: {sheet: 'town', col: 3, row: 2},
    BUSH: {sheet: 'town', col: 5, row: 0},
    SPROUT: {sheet: 'town', col: 5, row: 1},
    MUSHROOM: {sheet: 'town', col: 5, row: 2},
    FENCE_H: {sheet: 'town', col: 9, row: 6},
    FENCE_V: {sheet: 'town', col: 11, row: 4},
    WELL_TOP: {sheet: 'town', col: 8, row: 7},
    WELL_BASE: {sheet: 'town', col: 8, row: 8},
    SIGNPOST: {sheet: 'town', col: 11, row: 6},
    CART: {sheet: 'town', col: 9, row: 4},
    BEEHIVE: {sheet: 'town', col: 10, row: 7},
    TARGET: {sheet: 'town', col: 11, row: 7},
    LOG: {sheet: 'town', col: 10, row: 8},
    POT: {sheet: 'town', col: 11, row: 8},

    // Town house (3x2 mini cottage using blue/red roof + tan walls).
    HOUSE_BLUE_ROOF_L: {sheet: 'town', col: 0, row: 4},
    HOUSE_BLUE_ROOF_M: {sheet: 'town', col: 1, row: 4},
    HOUSE_BLUE_ROOF_R: {sheet: 'town', col: 2, row: 4},
    HOUSE_RED_ROOF_L: {sheet: 'town', col: 4, row: 4},
    HOUSE_RED_ROOF_M: {sheet: 'town', col: 5, row: 4},
    HOUSE_RED_ROOF_R: {sheet: 'town', col: 6, row: 4},
    HOUSE_WALL_WIN: {sheet: 'town', col: 0, row: 7},
    HOUSE_WALL_DOOR: {sheet: 'town', col: 1, row: 7},
    HOUSE_WALL_STONE_WIN: {sheet: 'town', col: 4, row: 7},
    HOUSE_WALL_STONE_DOOR: {sheet: 'town', col: 5, row: 7},

    // Dungeon ground, walls & decor.
    DUNGEON_FLOOR: {sheet: 'dungeon', col: 0, row: 4},
    DUNGEON_FLOOR_PEBBLE: {sheet: 'dungeon', col: 1, row: 4},
    DUNGEON_FLOOR_STONE: {sheet: 'dungeon', col: 6, row: 3},
    DUNGEON_STAIRS: {sheet: 'dungeon', col: 1, row: 3},
    DUNGEON_WALL: {sheet: 'dungeon', col: 4, row: 3},
    DUNGEON_WALL_BANNER: {sheet: 'dungeon', col: 5, row: 2},
    DUNGEON_WALL_BARS: {sheet: 'dungeon', col: 4, row: 2},
    DUNGEON_PILLAR: {sheet: 'dungeon', col: 10, row: 4},
    DUNGEON_FENCE: {sheet: 'dungeon', col: 5, row: 6},
    DUNGEON_PORTAL: {sheet: 'dungeon', col: 8, row: 2},
    DUNGEON_BARREL: {sheet: 'dungeon', col: 10, row: 6},
    DUNGEON_TABLE: {sheet: 'dungeon', col: 0, row: 6},
    DUNGEON_STOOL: {sheet: 'dungeon', col: 1, row: 6},
    DUNGEON_ANVIL: {sheet: 'dungeon', col: 2, row: 6},
    DUNGEON_MONOLITH: {sheet: 'dungeon', col: 5, row: 5},
    DUNGEON_VOID: {sheet: 'dungeon', col: 0, row: 0},

    // Characters & interactive sprites (from Tiny Dungeon).
    HERO: {sheet: 'dungeon', col: 2, row: 8},
    NPC_WIZARD: {sheet: 'dungeon', col: 0, row: 7},
    NPC_VILLAGER: {sheet: 'dungeon', col: 3, row: 8},
    NPC_MERCHANT: {sheet: 'dungeon', col: 2, row: 7},
    NPC_WARRIOR: {sheet: 'dungeon', col: 3, row: 7},
    NPC_ELDER: {sheet: 'dungeon', col: 4, row: 8},
    NPC_GOBLIN: {sheet: 'dungeon', col: 4, row: 9},
    NPC_CULTIST: {sheet: 'dungeon', col: 3, row: 9},
    CHEST_CLOSED: {sheet: 'dungeon', col: 5, row: 7},
    CHEST_OPEN: {sheet: 'dungeon', col: 7, row: 7},
};

/**
 * Pick an expressive RPG sprite for a Moodle activity based on modname and status.
 *
 * @param {string} modname Moodle module name (e.g. quiz, assign, forum).
 * @param {string} status Activity status ('locked', 'available', 'completed').
 * @returns {{sheet: string, col: number, row: number}}
 */
export const getActivitySprite = (modname, status) => {
    if (status === 'completed' && (modname === 'assign' || modname === 'workshop')) {
        return TILES.CHEST_OPEN;
    }

    switch (modname) {
        case 'quiz':
            return TILES.NPC_GOBLIN;
        case 'assign':
            return TILES.CHEST_CLOSED;
        case 'forum':
            return TILES.NPC_VILLAGER;
        case 'h5pactivity':
        case 'scorm':
        case 'lesson':
            return TILES.NPC_WIZARD;
        case 'page':
        case 'book':
        case 'resource':
        case 'folder':
            return TILES.NPC_ELDER;
        case 'url':
        case 'label':
            return TILES.SIGNPOST;
        case 'workshop':
        case 'glossary':
        case 'data':
        case 'choice':
            return TILES.NPC_MERCHANT;
        default:
            return TILES.NPC_WARRIOR;
    }
};
