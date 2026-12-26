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
 * Teacher visual RPG map editor page for format_rpg.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once('../../../config.php');
require_once(__DIR__ . '/lib.php');

$courseid = required_param('id', PARAM_INT);
$sectionnum = optional_param('section', 0, PARAM_INT);

$course = get_course($courseid);
require_login($course);

$context = context_course::instance($course->id);
require_capability('moodle/course:update', $context);

$urlparams = ['id' => $course->id];
if ($sectionnum > 0) {
    $urlparams['section'] = $sectionnum;
}

$PAGE->set_url(new moodle_url('/course/format/rpg/mapeditor.php', $urlparams));
$PAGE->set_context($context);
$PAGE->set_pagelayout('incourse');
$PAGE->set_title(get_string('editmaptitle', 'format_rpg') . ' — ' . format_string($course->shortname));
$PAGE->set_heading(format_string($course->fullname));

$format = course_get_format($course);
if (!($format instanceof format_rpg)) {
    redirect(new moodle_url('/course/view.php', ['id' => $course->id]));
}

$editor = new \format_rpg\output\map_editor($format, $sectionnum);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('format_rpg/map_editor', $editor->export_for_template($OUTPUT));
echo $OUTPUT->footer();
