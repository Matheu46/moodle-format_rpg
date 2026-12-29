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
use moodle_exception;

/**
 * External API to fetch a mod_assign activity as an in-game RPG Quest Scroll.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_assign extends external_api {
    /**
     * Define parameters for get_assign.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
        ]);
    }

    /**
     * Build the assignment payload for the current user.
     *
     * @param assign $assign Assignment manager instance.
     * @param \cm_info $cm Course module info.
     * @param context_module $context Module context.
     * @return array
     */
    public static function build_assign_payload(assign $assign, \cm_info $cm, context_module $context): array {
        global $DB, $USER;

        $instance = $assign->get_instance();
        $assign->update_effective_access($USER->id);

        $submission = $assign->get_user_submission($USER->id, false);
        $status = $submission ? (string)$submission->status : 'new';

        $statuslabel = get_string('assignstatus_new', 'format_rpg');
        $statusbadge = 'text-bg-secondary';
        if ($status === ASSIGN_SUBMISSION_STATUS_SUBMITTED) {
            $statuslabel = get_string('assignstatus_submitted', 'format_rpg');
            $statusbadge = 'text-bg-success';
        } else if ($status === ASSIGN_SUBMISSION_STATUS_DRAFT) {
            $statuslabel = get_string('assignstatus_draft', 'format_rpg');
            $statusbadge = 'text-bg-warning';
        } else if ($status === ASSIGN_SUBMISSION_STATUS_REOPENED) {
            $statuslabel = get_string('assignstatus_reopened', 'format_rpg');
            $statusbadge = 'text-bg-info';
        }

        // Check enabled submission plugins.
        $onlinetextplugin = $assign->get_submission_plugin_by_type('onlinetext');
        $fileplugin = $assign->get_submission_plugin_by_type('file');
        $hasonlinetext = $onlinetextplugin && $onlinetextplugin->is_enabled() && $onlinetextplugin->is_visible();
        $hasfiles = $fileplugin && $fileplugin->is_enabled() && $fileplugin->is_visible();

        // Read existing online text if present.
        $currenttext = '';
        if ($hasonlinetext && $submission) {
            $otrec = $DB->get_record('assignsubmission_onlinetext', ['submission' => $submission->id]);
            if ($otrec && !empty($otrec->onlinetext)) {
                $currenttext = trim(html_to_text($otrec->onlinetext, 0, false));
            }
        }

        $cansubmit = $hasonlinetext
            && has_capability('mod/assign:submit', $context)
            && is_enrolled($context, $USER->id, 'mod/assign:submit')
            && $assign->submissions_open($USER->id)
            && empty($instance->requiresubmissionstatement);

        // Fetch grade if graded.
        $gradestr = '';
        $grade = $assign->get_user_grade($USER->id, false);
        if ($grade && $grade->grade !== null && (float)$grade->grade >= 0) {
            $gradestr = $assign->display_grade($grade->grade, false);
        }

        $duedate = '';
        if (!empty($instance->duedate)) {
            $duedate = userdate($instance->duedate, get_string('strftimedatetimeshort', 'langconfig'));
        }

        $introhtml = '';
        if (!empty($instance->intro)) {
            $intro = file_rewrite_pluginfile_urls(
                $instance->intro,
                'pluginfile.php',
                $context->id,
                'mod_assign',
                'intro',
                null
            );
            $introhtml = format_text($intro, $instance->introformat, ['context' => $context]);
        }

        return [
            'cmid' => (int)$cm->id,
            'title' => format_string($instance->name, true, ['context' => $context]),
            'introhtml' => $introhtml,
            'url' => $cm->url->out(false),
            'duedate' => $duedate,
            'status' => $status,
            'statuslabel' => $statuslabel,
            'statusbadge' => $statusbadge,
            'grade' => (string)$gradestr,
            'hasonlinetext' => (bool)$hasonlinetext,
            'hasfiles' => (bool)$hasfiles,
            'cansubmit' => (bool)$cansubmit,
            'currenttext' => $currenttext,
            'isdraftmode' => !empty($instance->submissiondrafts),
        ];
    }

    /**
     * Fetch assignment details and trigger official view/completion tracking.
     *
     * @param int $cmid Course module ID.
     * @return array
     */
    public static function execute(int $cmid): array {
        global $CFG;

        require_once($CFG->dirroot . '/mod/assign/locallib.php');
        require_once($CFG->libdir . '/filelib.php');
        require_once($CFG->libdir . '/completionlib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'assign');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/assign:view', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $assign = new assign($context, $cm, $course);

        // Trigger official view event & view-based completion.
        $completion = new \completion_info($course);
        $completion->set_module_viewed($cm);
        $event = \mod_assign\event\course_module_viewed::create([
            'objectid' => $assign->get_instance()->id,
            'context' => $context,
        ]);
        $event->add_record_snapshot('course', $course);
        $event->add_record_snapshot('assign', $assign->get_instance());
        $event->trigger();

        return self::build_assign_payload($assign, $cm, $context);
    }

    /**
     * Define return structure for get_assign.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'title' => new external_value(PARAM_TEXT, 'Assignment title'),
            'introhtml' => new external_value(PARAM_RAW, 'Formatted assignment instructions'),
            'url' => new external_value(PARAM_URL, 'Direct activity URL'),
            'duedate' => new external_value(PARAM_TEXT, 'Formatted due date or empty'),
            'status' => new external_value(PARAM_ALPHA, 'Submission status code'),
            'statuslabel' => new external_value(PARAM_TEXT, 'Localized submission status'),
            'statusbadge' => new external_value(PARAM_TEXT, 'Bootstrap badge class'),
            'grade' => new external_value(PARAM_TEXT, 'Formatted grade if graded'),
            'hasonlinetext' => new external_value(PARAM_BOOL, 'Whether online text submission is enabled'),
            'hasfiles' => new external_value(PARAM_BOOL, 'Whether file submission is enabled'),
            'cansubmit' => new external_value(PARAM_BOOL, 'Whether user can submit inline text now'),
            'currenttext' => new external_value(PARAM_RAW, 'Existing online text submission'),
            'isdraftmode' => new external_value(PARAM_BOOL, 'Whether submission requires manual finalization'),
        ]);
    }
}
