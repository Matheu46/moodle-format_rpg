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

namespace format_rpg\output;

use format_rpg;
use moodle_url;
use renderable;
use renderer_base;
use stdClass;
use templatable;

/**
 * Renderable data provider for the visual RPG map editor.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class map_editor implements renderable, templatable {
    /** @var format_rpg Course format instance. */
    protected format_rpg $format;

    /** @var int Initial section number to focus in the editor. */
    protected int $initialsection;

    /**
     * Constructor.
     *
     * @param format_rpg $format Course format instance.
     * @param int $initialsection Optional initial section number.
     */
    public function __construct(format_rpg $format, int $initialsection = 0) {
        $this->format = $format;
        $this->initialsection = $initialsection;
    }

    /**
     * Export data for the map_editor template.
     *
     * @param renderer_base $output Renderer instance.
     * @return stdClass
     */
    public function export_for_template(renderer_base $output): stdClass {
        $course = $this->format->get_course();
        $coursemap = new course_map($this->format);
        $mapdata = $coursemap->export_for_template($output);

        $backurl = new moodle_url('/course/view.php', ['id' => $course->id]);

        $data = new stdClass();
        $data->courseid = (int)$course->id;
        $data->backurl = $backurl->out(false);
        $data->hassections = $mapdata->hassections;
        $data->sections = $mapdata->sections;
        $data->initialsection = $this->initialsection;
        $data->mapdatajson = $mapdata->mapdatajson;

        return $data;
    }
}
