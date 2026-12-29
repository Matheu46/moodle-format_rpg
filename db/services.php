<?php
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
 * Web service definitions for format_rpg.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'format_rpg_save_map' => [
        'classname' => 'format_rpg\external\save_map',
        'description' => 'Save or reset a custom RPG map layout for a course section.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'moodle/course:update',
    ],
    'format_rpg_get_state' => [
        'classname' => 'format_rpg\external\get_state',
        'description' => 'Fetch updated RPG course map state including completion and availability.',
        'type' => 'read',
        'ajax' => true,
    ],
    'format_rpg_get_page_content' => [
        'classname' => 'format_rpg\external\get_page_content',
        'description' => 'Fetch formatted HTML content for a mod_page activity and record view completion.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/page:view',
    ],
    'format_rpg_get_choice' => [
        'classname' => 'format_rpg\external\get_choice',
        'description' => 'Fetch a mod_choice activity for native RPG dialogue rendering.',
        'type' => 'write',
        'ajax' => true,
    ],
    'format_rpg_submit_choice' => [
        'classname' => 'format_rpg\external\submit_choice',
        'description' => 'Submit a response to a mod_choice activity directly from the RPG UI.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/choice:choose',
    ],
    'format_rpg_get_glossary' => [
        'classname' => 'format_rpg\external\get_glossary',
        'description' => 'Fetch a mod_glossary activity as an in-game RPG Grimoire.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/glossary:view',
    ],
    'format_rpg_add_glossary_entry' => [
        'classname' => 'format_rpg\external\add_glossary_entry',
        'description' => 'Add a new entry to a mod_glossary activity from the RPG Grimoire.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/glossary:write',
    ],
    'format_rpg_get_forum' => [
        'classname' => 'format_rpg\external\get_forum',
        'description' => 'Fetch a mod_forum activity as an in-game RPG Tavern Notice Board.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/forum:viewdiscussion',
    ],
    'format_rpg_add_forum_discussion' => [
        'classname' => 'format_rpg\external\add_forum_discussion',
        'description' => 'Create a new discussion in a mod_forum activity from the RPG Tavern Board.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/forum:startdiscussion',
    ],
    'format_rpg_add_forum_reply' => [
        'classname' => 'format_rpg\external\add_forum_reply',
        'description' => 'Post a reply to a mod_forum discussion from the RPG Tavern Board.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/forum:replypost',
    ],
    'format_rpg_get_url' => [
        'classname' => 'format_rpg\external\get_url',
        'description' => 'Fetch a mod_url resource for in-game RPG rendering and record view completion.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/url:view',
    ],
    'format_rpg_get_assign' => [
        'classname' => 'format_rpg\external\get_assign',
        'description' => 'Fetch a mod_assign activity as an in-game RPG Quest Scroll.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/assign:view',
    ],
    'format_rpg_submit_assign' => [
        'classname' => 'format_rpg\external\submit_assign',
        'description' => 'Submit an online text response to a mod_assign activity from the RPG Quest Scroll.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/assign:submit',
    ],
];
