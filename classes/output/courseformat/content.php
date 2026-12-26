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

namespace format_rpg\output\courseformat;

use core_courseformat\output\local\content as content_base;
use format_rpg;
use format_rpg\output\course_map;
use moodle_url;
use renderer_base;
use stdClass;

/**
 * Course content output class for format_rpg.
 *
 * Renders the native Moodle course content when editing, viewing a single section,
 * or when the user selects List mode. Otherwise renders Section 0 as a fixed header
 * strip above the interactive RPG canvas.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class content extends content_base {
    /** @var bool Allow adding sections after each topic in editing mode. */
    protected $hasaddsection = true;

    /**
     * Determine whether the RPG interactive view should be rendered.
     *
     * @return bool
     */
    protected function is_rpg_mode(): bool {
        global $PAGE;
        if ($PAGE->user_is_editing()) {
            return false;
        }
        if ($this->format->get_sectionnum() !== null) {
            return false;
        }
        /** @var format_rpg $format */
        $format = $this->format;
        return $format->get_active_view_mode() === format_rpg::VIEW_RPG;
    }

    /**
     * Get the template name to render.
     *
     * @param renderer_base $renderer Renderer instance.
     * @return string
     */
    public function get_template_name(renderer_base $renderer): string {
        global $PAGE;
        if (!$PAGE->user_is_editing() && $this->format->get_sectionnum() === null) {
            return 'format_rpg/local/content';
        }
        return parent::get_template_name($renderer);
    }

    /**
     * Export data for the template.
     *
     * @param renderer_base $output Renderer instance.
     * @return stdClass
     */
    public function export_for_template(renderer_base $output) {
        global $PAGE;

        $data = parent::export_for_template($output);

        if ($PAGE->user_is_editing() || $this->format->get_sectionnum() !== null) {
            return $data;
        }

        $course = $this->format->get_course();
        $coursecontext = \context_course::instance($course->id);
        $isrpg = $this->is_rpg_mode();

        $toggleparams = [
            'id' => $course->id,
            'view' => $isrpg ? format_rpg::VIEW_LIST : format_rpg::VIEW_RPG,
            'sesskey' => sesskey(),
        ];
        $toggleurl = new moodle_url('/course/format/rpg/toggle.php', $toggleparams);

        $caneditmap = has_capability('moodle/course:update', $coursecontext);
        $editmapurl = new moodle_url('/course/format/rpg/mapeditor.php', ['id' => $course->id]);

        $data->isrpgmode = $isrpg;
        $data->toggleurl = $toggleurl->out(false);
        $data->togglelabel = $isrpg
            ? get_string('switchtolist', 'format_rpg')
            : get_string('switchtorpg', 'format_rpg');
        $data->caneditmap = $caneditmap;
        $data->editmapurl = $editmapurl->out(false);

        if ($isrpg) {
            if (empty($data->initialsection) && !empty($data->sections)) {
                foreach ($data->sections as $section) {
                    if (isset($section->num) && (int)$section->num === 0) {
                        $data->initialsection = $section;
                        break;
                    }
                }
            }
            /** @var format_rpg $format */
            $format = $this->format;
            $coursemap = new course_map($format);
            $data->coursemap = $coursemap->export_for_template($output);
        }

        return $data;
    }
}
