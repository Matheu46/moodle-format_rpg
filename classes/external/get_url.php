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
use core_external\external_single_structure;
use core_external\external_value;
use moodle_exception;

/**
 * External API to fetch a mod_url resource for in-game RPG rendering and trigger url_view().
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_url extends external_api {
    /**
     * Define parameters for get_url.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
        ]);
    }

    /**
     * Fetch URL details, resolve parameters, and record official url_view().
     *
     * @param int $cmid Course module ID.
     * @return array
     */
    public static function execute(int $cmid): array {
        global $CFG, $DB;

        require_once($CFG->dirroot . '/mod/url/lib.php');
        require_once($CFG->dirroot . '/mod/url/locallib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'url');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/url:view', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $urlrecord = $DB->get_record('url', ['id' => $cm->instance], '*', MUST_EXIST);

        // Trigger official view event and automatic view-based completion.
        url_view($urlrecord, $course, $cm, $context);

        $fullurl = (string)url_get_full_url($urlrecord, $cm, $course);
        $host = parse_url($fullurl, PHP_URL_HOST) ?: $fullurl;

        $introhtml = '';
        if (!empty($urlrecord->intro)) {
            $intro = file_rewrite_pluginfile_urls(
                $urlrecord->intro,
                'pluginfile.php',
                $context->id,
                'mod_url',
                'intro',
                null
            );
            $introhtml = format_text($intro, $urlrecord->introformat, ['context' => $context]);
        }

        return [
            'cmid' => (int)$cm->id,
            'title' => format_string($urlrecord->name, true, ['context' => $context]),
            'introhtml' => $introhtml,
            'externalurl' => $fullurl,
            'displayhost' => (string)$host,
            'moodleurl' => $cm->url->out(false),
        ];
    }

    /**
     * Define return structure for get_url.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'title' => new external_value(PARAM_TEXT, 'Resource title'),
            'introhtml' => new external_value(PARAM_RAW, 'Formatted intro HTML'),
            'externalurl' => new external_value(PARAM_RAW, 'Resolved external URL'),
            'displayhost' => new external_value(PARAM_TEXT, 'Display hostname'),
            'moodleurl' => new external_value(PARAM_URL, 'Direct Moodle activity URL'),
        ]);
    }
}
