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

namespace format_rpg\external;

use context_course;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use format_rpg;
use format_rpg\output\course_map;

/**
 * External API to fetch live RPG course state (completion, availability, progress).
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_state extends external_api {
    /**
     * Define parameters for get_state.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course ID'),
        ]);
    }

    /**
     * Return fresh JSON state for the RPG course map.
     *
     * @param int $courseid Course ID.
     * @return array
     */
    public static function execute(int $courseid): array {
        global $CFG, $PAGE;

        require_once($CFG->dirroot . '/course/format/lib.php');
        require_once($CFG->dirroot . '/course/format/rpg/lib.php');
        require_once($CFG->libdir . '/completionlib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'courseid' => $courseid,
        ]);

        $course = get_course($params['courseid']);
        $context = context_course::instance($course->id);
        self::validate_context($context);

        $format = course_get_format($course);
        if (!($format instanceof format_rpg)) {
            return ['statejson' => '{}'];
        }

        $PAGE->set_context($context);
        $renderer = $PAGE->get_renderer('format_rpg');
        $coursemap = new course_map($format);
        $payload = $coursemap->build_payload($renderer);

        return [
            'statejson' => json_encode($payload, JSON_UNESCAPED_UNICODE),
        ];
    }

    /**
     * Define return structure for get_state.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'statejson' => new external_value(PARAM_RAW, 'Serialized JSON course map state'),
        ]);
    }
}
