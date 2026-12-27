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
 * External API to fetch a mod_choice activity for native RPG dialogue rendering.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_choice extends external_api {
    /**
     * Define parameters for get_choice.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
        ]);
    }

    /**
     * Build the choice payload for the current user.
     *
     * @param \stdClass $course Course record.
     * @param \cm_info $cm Course module info.
     * @param context_module $context Module context.
     * @return array
     */
    public static function build_choice_payload(\stdClass $course, \cm_info $cm, context_module $context): array {
        global $USER;

        $choice = choice_get_choice($cm->instance);
        if (!$choice) {
            throw new moodle_exception('invalidcoursemodule');
        }

        [$choiceopen, $warnings] = choice_get_availability_status($choice);
        $groupmode = groups_get_activity_groupmode($cm);
        $allresponses = choice_get_response_data($choice, $cm, $groupmode, (bool)$choice->onlyactive);
        $current = choice_get_my_response($choice);
        $prepared = choice_prepare_options($choice, $USER, $cm, $allresponses);

        $hasanswered = !empty($current);
        $cananswer = $choiceopen
            && !empty($prepared['hascapability'])
            && (!$hasanswered || !empty($choice->allowupdate));
        $showresults = choice_can_view_results($choice, $current, $choiceopen);

        $totalresponses = 0;
        foreach ($prepared['options'] as $opt) {
            $totalresponses += (int)$opt->countanswers;
        }

        $options = [];
        foreach ($prepared['options'] as $opt) {
            $count = (int)$opt->countanswers;
            $percent = $totalresponses > 0 ? (int)round(($count / $totalresponses) * 100) : 0;
            $options[] = [
                'id' => (int)$opt->attributes->value,
                'text' => (string)$opt->text,
                'checked' => !empty($opt->attributes->checked),
                'disabled' => !empty($opt->attributes->disabled) || !$cananswer,
                'count' => $count,
                'maxanswers' => (int)$opt->maxanswers,
                'showlimit' => !empty($choice->limitanswers) && !empty($choice->showavailable),
                'percent' => $percent,
            ];
        }

        $introhtml = '';
        if (!empty($choice->intro)) {
            $intro = file_rewrite_pluginfile_urls(
                $choice->intro,
                'pluginfile.php',
                $context->id,
                'mod_choice',
                'intro',
                null
            );
            $introhtml = format_text($intro, $choice->introformat, ['context' => $context]);
        }

        $warningmsg = '';
        if (!empty($warnings)) {
            $first = reset($warnings);
            if (is_array($first) && !empty($first['message'])) {
                $warningmsg = (string)$first['message'];
            } else if (is_string($first)) {
                $warningmsg = $first;
            }
        }

        return [
            'cmid' => (int)$cm->id,
            'title' => format_string($choice->name, true, ['context' => $context]),
            'introhtml' => $introhtml,
            'url' => $cm->url->out(false),
            'choiceopen' => (bool)$choiceopen,
            'cananswer' => (bool)$cananswer,
            'allowmultiple' => !empty($choice->allowmultiple),
            'allowupdate' => !empty($choice->allowupdate),
            'hasanswered' => (bool)$hasanswered,
            'showresults' => (bool)$showresults,
            'warning' => $warningmsg,
            'options' => $options,
        ];
    }

    /**
     * Fetch choice options, status, and trigger official choice_view().
     *
     * @param int $cmid Course module ID.
     * @return array
     */
    public static function execute(int $cmid): array {
        global $CFG;

        require_once($CFG->dirroot . '/mod/choice/lib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'choice');
        $context = context_module::instance($cm->id);
        self::validate_context($context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $choice = choice_get_choice($cm->instance);
        if ($choice) {
            choice_view($choice, $course, $cm, $context);
        }

        return self::build_choice_payload($course, $cm, $context);
    }

    /**
     * Define return structure for get_choice.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'title' => new external_value(PARAM_TEXT, 'Choice activity title'),
            'introhtml' => new external_value(PARAM_RAW, 'Formatted intro HTML'),
            'url' => new external_value(PARAM_URL, 'Direct activity URL'),
            'choiceopen' => new external_value(PARAM_BOOL, 'Whether choice is currently open'),
            'cananswer' => new external_value(PARAM_BOOL, 'Whether user can submit or update a response'),
            'allowmultiple' => new external_value(PARAM_BOOL, 'Whether multiple selections are allowed'),
            'allowupdate' => new external_value(PARAM_BOOL, 'Whether user can update an existing answer'),
            'hasanswered' => new external_value(PARAM_BOOL, 'Whether user has already answered'),
            'showresults' => new external_value(PARAM_BOOL, 'Whether results can be shown to the user'),
            'warning' => new external_value(PARAM_TEXT, 'Optional availability warning message'),
            'options' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_INT, 'Option ID'),
                    'text' => new external_value(PARAM_TEXT, 'Option text'),
                    'checked' => new external_value(PARAM_BOOL, 'Selected by current user'),
                    'disabled' => new external_value(PARAM_BOOL, 'Whether option is disabled or full'),
                    'count' => new external_value(PARAM_INT, 'Number of responses'),
                    'maxanswers' => new external_value(PARAM_INT, 'Max answers limit'),
                    'showlimit' => new external_value(PARAM_BOOL, 'Whether to display remaining slots'),
                    'percent' => new external_value(PARAM_INT, 'Percentage of total responses'),
                ])
            ),
        ]);
    }
}
