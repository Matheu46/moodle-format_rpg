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
 * External API to fetch a mod_glossary activity as an in-game RPG Grimoire.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_glossary extends external_api {
    /**
     * Define parameters for get_glossary.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
        ]);
    }

    /**
     * Build the full glossary payload for the current user.
     *
     * @param \stdClass $glossary Glossary DB record.
     * @param \cm_info $cm Course module info.
     * @param context_module $context Module context.
     * @return array
     */
    public static function build_glossary_payload(\stdClass $glossary, \cm_info $cm, context_module $context): array {
        global $DB, $USER;

        $canapprove = has_capability('mod/glossary:approve', $context);
        $canwrite = has_capability('mod/glossary:write', $context);

        $userfieldsapi = \core_user\fields::for_name();
        $userfields = $userfieldsapi->get_sql('u', false, '', '', false)->selects;

        $params = ['glossaryid' => $glossary->id];
        $where = 'ge.glossaryid = :glossaryid';
        if (!$canapprove) {
            $where .= ' AND (ge.approved = 1 OR ge.userid = :userid)';
            $params['userid'] = $USER->id;
        }

        $sql = "SELECT ge.id, ge.concept, ge.definition, ge.definitionformat,
                       ge.approved, ge.timemodified, {$userfields}
                  FROM {glossary_entries} ge
                  JOIN {user} u ON u.id = ge.userid
                 WHERE {$where}
              ORDER BY LOWER(ge.concept) ASC, ge.id ASC";

        $records = $DB->get_records_sql($sql, $params, 0, 200);

        $entries = [];
        foreach ($records as $rec) {
            $def = file_rewrite_pluginfile_urls(
                $rec->definition,
                'pluginfile.php',
                $context->id,
                'mod_glossary',
                'entry',
                $rec->id
            );
            $defhtml = format_text($def, $rec->definitionformat, [
                'context' => $context,
                'overflowdiv' => true,
            ]);

            $entries[] = [
                'id' => (int)$rec->id,
                'concept' => format_string($rec->concept, true, ['context' => $context]),
                'definitionhtml' => $defhtml,
                'author' => fullname($rec),
                'approved' => !empty($rec->approved),
                'timemodified' => userdate($rec->timemodified, get_string('strftimedatetimeshort', 'langconfig')),
            ];
        }

        $introhtml = '';
        if (!empty($glossary->intro)) {
            $intro = file_rewrite_pluginfile_urls(
                $glossary->intro,
                'pluginfile.php',
                $context->id,
                'mod_glossary',
                'intro',
                null
            );
            $introhtml = format_text($intro, $glossary->introformat, ['context' => $context]);
        }

        return [
            'cmid' => (int)$cm->id,
            'title' => format_string($glossary->name, true, ['context' => $context]),
            'introhtml' => $introhtml,
            'url' => $cm->url->out(false),
            'canwrite' => (bool)$canwrite,
            'entries' => $entries,
        ];
    }

    /**
     * Fetch glossary entries and trigger official glossary_view().
     *
     * @param int $cmid Course module ID.
     * @return array
     */
    public static function execute(int $cmid): array {
        global $CFG, $DB;

        require_once($CFG->dirroot . '/mod/glossary/lib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'glossary');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/glossary:view', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $glossary = $DB->get_record('glossary', ['id' => $cm->instance], '*', MUST_EXIST);
        glossary_view($glossary, $course, $cm, $context, 'letter');

        return self::build_glossary_payload($glossary, $cm, $context);
    }

    /**
     * Define return structure for get_glossary.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'title' => new external_value(PARAM_TEXT, 'Glossary title'),
            'introhtml' => new external_value(PARAM_RAW, 'Formatted intro HTML'),
            'url' => new external_value(PARAM_URL, 'Direct activity URL'),
            'canwrite' => new external_value(PARAM_BOOL, 'Whether user can add entries'),
            'entries' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_INT, 'Entry ID'),
                    'concept' => new external_value(PARAM_TEXT, 'Entry concept title'),
                    'definitionhtml' => new external_value(PARAM_RAW, 'Formatted definition HTML'),
                    'author' => new external_value(PARAM_TEXT, 'Author full name'),
                    'approved' => new external_value(PARAM_BOOL, 'Whether entry is approved'),
                    'timemodified' => new external_value(PARAM_TEXT, 'Formatted last modified date'),
                ])
            ),
        ]);
    }
}
