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
 * Toggle between RPG map view and standard list view for a course.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once('../../../config.php');
require_once(__DIR__ . '/lib.php');

$courseid = required_param('id', PARAM_INT);
$view = required_param('view', PARAM_ALPHA);

$course = get_course($courseid);
require_login($course);
require_sesskey();

if (in_array($view, [format_rpg::VIEW_RPG, format_rpg::VIEW_LIST], true)) {
    set_user_preference(format_rpg::get_view_preference_name($course->id), $view);
}

redirect(new moodle_url('/course/view.php', ['id' => $course->id]));
