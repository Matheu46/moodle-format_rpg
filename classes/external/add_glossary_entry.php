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
use invalid_parameter_exception;
use moodle_exception;
use stdClass;

/**
 * External API to add a new mod_glossary entry directly from the in-game RPG Grimoire.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class add_glossary_entry extends external_api {
    /**
     * Define parameters for add_glossary_entry.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'concept' => new external_value(PARAM_TEXT, 'Concept title'),
            'definition' => new external_value(PARAM_RAW, 'Plain text definition'),
        ]);
    }

    /**
     * Create a new glossary entry and return the refreshed Grimoire payload.
     *
     * @param int $cmid Course module ID.
     * @param string $concept Entry concept.
     * @param string $definition Entry definition text.
     * @return array
     */
    public static function execute(int $cmid, string $concept, string $definition): array {
        global $CFG, $DB;

        require_once($CFG->dirroot . '/mod/glossary/lib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'concept' => $concept,
            'definition' => $definition,
        ]);

        $cleanconcept = trim($params['concept']);
        $cleandef = trim($params['definition']);
        if ($cleanconcept === '' || $cleandef === '') {
            throw new invalid_parameter_exception('Concept and definition are required.');
        }

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'glossary');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/glossary:write', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $glossary = $DB->get_record('glossary', ['id' => $cm->instance], '*', MUST_EXIST);

        if (empty($glossary->allowduplicatedentries) && glossary_concept_exists($glossary, $cleanconcept)) {
            throw new moodle_exception('errconceptalreadyexists', 'glossary');
        }

        $entry = new stdClass();
        $entry->id = null;
        $entry->aliases = '';
        $entry->usedynalink = !empty($CFG->glossary_linkentries);
        $entry->casesensitive = !empty($CFG->glossary_casesensitive);
        $entry->fullmatch = !empty($CFG->glossary_fullmatch);
        $entry->concept = $cleanconcept;
        $entry->definition_editor = [
            'text' => $cleandef,
            'format' => FORMAT_PLAIN,
        ];

        $saved = glossary_edit_entry($entry, $course, $cm, $glossary, $context);
        $payload = get_glossary::build_glossary_payload($glossary, $cm, $context);
        $payload['newentryid'] = (int)$saved->id;

        return $payload;
    }

    /**
     * Define return structure for add_glossary_entry.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        $base = get_glossary::execute_returns();
        $keys = $base->keys;
        $keys['newentryid'] = new external_value(PARAM_INT, 'Newly created entry ID');
        return new external_single_structure($keys);
    }
}
