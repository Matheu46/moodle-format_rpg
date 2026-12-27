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

use context_module;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use moodle_exception;

/**
 * External API to submit a user's mod_choice response directly from the RPG UI.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class submit_choice extends external_api {
    /**
     * Define parameters for submit_choice.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'optionids' => new external_multiple_structure(
                new external_value(PARAM_INT, 'Selected option ID'),
                'Selected choice option IDs'
            ),
        ]);
    }

    /**
     * Save the user's choice response and return the updated choice payload.
     *
     * @param int $cmid Course module ID.
     * @param array $optionids Selected option IDs.
     * @return array
     */
    public static function execute(int $cmid, array $optionids): array {
        global $CFG, $USER;

        require_once($CFG->dirroot . '/mod/choice/lib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'optionids' => $optionids,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'choice');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/choice:choose', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        if (!is_enrolled($context, $USER->id, 'mod/choice:choose')) {
            throw new moodle_exception('nopermissiontosubmit', 'choice');
        }

        $choice = choice_get_choice($cm->instance);
        if (!$choice) {
            throw new moodle_exception('invalidcoursemodule');
        }

        [$choiceopen] = choice_get_availability_status($choice);
        if (!$choiceopen) {
            throw new moodle_exception('expired', 'choice');
        }

        $current = choice_get_my_response($choice);
        if (!empty($current) && empty($choice->allowupdate)) {
            throw new moodle_exception('cannotsubmit', 'choice');
        }

        $cleanids = array_values(array_map('intval', $params['optionids']));
        if (empty($cleanids)) {
            throw new moodle_exception('atleastoneoption', 'choice');
        }

        $submission = !empty($choice->allowmultiple) ? $cleanids : $cleanids[0];
        choice_user_submit_response($submission, $choice, $USER->id, $course, $cm);

        return get_choice::build_choice_payload($course, $cm, $context);
    }

    /**
     * Define return structure for submit_choice.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return get_choice::execute_returns();
    }
}
