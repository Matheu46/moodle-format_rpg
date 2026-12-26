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
use invalid_parameter_exception;
use stdClass;

/**
 * External API to save or reset a custom RPG section map.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class save_map extends external_api {
    /**
     * Define parameters for save_map.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course ID'),
            'sectionid' => new external_value(PARAM_INT, 'Course section ID'),
            'mapjson' => new external_value(PARAM_RAW, 'Serialized JSON map data, or empty string to reset'),
        ]);
    }

    /**
     * Save or reset the custom RPG map for a section.
     *
     * @param int $courseid Course ID.
     * @param int $sectionid Course section ID.
     * @param string $mapjson Serialized JSON string, or empty to reset.
     * @return array
     */
    public static function execute(int $courseid, int $sectionid, string $mapjson): array {
        global $DB, $USER;

        $params = self::validate_parameters(self::execute_parameters(), [
            'courseid' => $courseid,
            'sectionid' => $sectionid,
            'mapjson' => $mapjson,
        ]);

        $context = context_course::instance($params['courseid']);
        self::validate_context($context);
        require_capability('moodle/course:update', $context);

        // Verify that the section belongs to this course.
        $section = $DB->get_record(
            'course_sections',
            ['id' => $params['sectionid'], 'course' => $params['courseid']],
            'id, section',
            MUST_EXIST
        );

        $trimmed = trim($params['mapjson']);
        if ($trimmed === '') {
            $DB->delete_records('format_rpg_maps', [
                'courseid' => $params['courseid'],
                'sectionid' => $section->id,
            ]);
            return [
                'status' => true,
                'reset' => true,
            ];
        }

        $decoded = json_decode($trimmed, true);
        if (!is_array($decoded) || !isset($decoded['ground']) || !isset($decoded['decor']) || !isset($decoded['solid'])) {
            throw new invalid_parameter_exception('Invalid RPG map JSON payload.');
        }

        $normalized = json_encode($decoded, JSON_UNESCAPED_UNICODE);
        $now = time();

        $existing = $DB->get_record('format_rpg_maps', [
            'courseid' => $params['courseid'],
            'sectionid' => $section->id,
        ]);

        if ($existing) {
            $existing->mapjson = $normalized;
            $existing->usermodified = $USER->id;
            $existing->timemodified = $now;
            $DB->update_record('format_rpg_maps', $existing);
        } else {
            $record = new stdClass();
            $record->courseid = $params['courseid'];
            $record->sectionid = $section->id;
            $record->mapjson = $normalized;
            $record->usermodified = $USER->id;
            $record->timemodified = $now;
            $DB->insert_record('format_rpg_maps', $record);
        }

        return [
            'status' => true,
            'reset' => false,
        ];
    }

    /**
     * Define return structure for save_map.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'status' => new external_value(PARAM_BOOL, 'Whether the operation succeeded'),
            'reset' => new external_value(PARAM_BOOL, 'Whether the map was reset to default'),
        ]);
    }
}
