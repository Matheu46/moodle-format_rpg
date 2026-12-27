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
 * External API to fetch formatted HTML content for a mod_page activity
 * and trigger official view/completion tracking.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_page_content extends external_api {
    /**
     * Define parameters for get_page_content.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
        ]);
    }

    /**
     * Fetch formatted page HTML and record page_view().
     *
     * @param int $cmid Course module ID.
     * @return array
     */
    public static function execute(int $cmid): array {
        global $CFG, $DB;

        require_once($CFG->dirroot . '/mod/page/lib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'page');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/page:view', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $page = $DB->get_record('page', ['id' => $cm->instance], '*', MUST_EXIST);

        // Trigger official page_view event and automatic view-based completion.
        page_view($page, $course, $cm, $context);

        $content = file_rewrite_pluginfile_urls(
            $page->content,
            'pluginfile.php',
            $context->id,
            'mod_page',
            'content',
            $page->revision
        );
        $formatoptions = [
            'noclean' => true,
            'overflowdiv' => true,
            'context' => $context,
        ];
        $formatted = format_text($content, $page->contentformat, $formatoptions);

        return [
            'title' => format_string($page->name, true, ['context' => $context]),
            'contenthtml' => $formatted,
            'url' => $cm->url->out(false),
        ];
    }

    /**
     * Define return structure for get_page_content.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'title' => new external_value(PARAM_TEXT, 'Page title'),
            'contenthtml' => new external_value(PARAM_RAW, 'Formatted HTML content'),
            'url' => new external_value(PARAM_URL, 'Direct activity URL'),
        ]);
    }
}
