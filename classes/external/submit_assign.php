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

use assign;
use context_module;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use invalid_parameter_exception;
use moodle_exception;
use stdClass;

/**
 * External API to submit an online-text mod_assign response directly from the RPG Quest Scroll.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class submit_assign extends external_api {
    /**
     * Define parameters for submit_assign.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'text' => new external_value(PARAM_RAW, 'Plain text submission content'),
        ]);
    }

    /**
     * Save the student's online text submission and return the updated assignment payload.
     *
     * @param int $cmid Course module ID.
     * @param string $text Plain text answer.
     * @return array
     */
    public static function execute(int $cmid, string $text): array {
        global $CFG, $USER;

        require_once($CFG->dirroot . '/mod/assign/locallib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'text' => $text,
        ]);

        $cleantext = trim($params['text']);
        if ($cleantext === '') {
            throw new invalid_parameter_exception('Submission text is required.');
        }

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'assign');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/assign:submit', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        if (!is_enrolled($context, $USER->id, 'mod/assign:submit')) {
            throw new moodle_exception('nopermission');
        }

        $assign = new assign($context, $cm, $course);
        $assign->update_effective_access($USER->id);

        if (!$assign->submissions_open($USER->id)) {
            throw new moodle_exception('duedatereached', 'assign');
        }

        $submissiondata = new stdClass();
        $submissiondata->onlinetext_editor = [
            'text' => $cleantext,
            'format' => FORMAT_PLAIN,
            'itemid' => 0,
        ];

        $notices = [];
        $saved = $assign->save_submission($submissiondata, $notices);
        if (!$saved && !empty($notices)) {
            throw new moodle_exception('error', '', '', implode(' ', $notices));
        }

        return get_assign::build_assign_payload($assign, $cm, $context);
    }

    /**
     * Define return structure for submit_assign.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return get_assign::execute_returns();
    }
}
