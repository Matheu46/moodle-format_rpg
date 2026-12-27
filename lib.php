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

/**
 * Main class for the RPG course format.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();
require_once($CFG->dirroot . '/course/format/lib.php');

use core\lang_string;
use core\output\choicelist;
use core\output\inplace_editable;

/**
 * Main class for the RPG course format.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class format_rpg extends core_courseformat\base {
    /** @var string RPG interactive map view mode. */
    public const VIEW_RPG = 'rpg';

    /** @var string Standard Moodle list view mode. */
    public const VIEW_LIST = 'list';

    /** @var string Town biome (Kenney Tiny Town). */
    public const BIOME_TOWN = 'town';

    /** @var string Dungeon biome (Kenney Tiny Dungeon). */
    public const BIOME_DUNGEON = 'dungeon';

    /** @var string Inherit biome from course settings. */
    public const BIOME_INHERIT = 'inherit';

    /** @var string Open activities inside an in-game modal. */
    public const OPEN_MODAL = 'modal';

    /** @var string Open activities in a new browser tab. */
    public const OPEN_NEWTAB = 'newtab';

    /** @var string Open activities in the same page. */
    public const OPEN_SAMEPAGE = 'samepage';

    /**
     * Returns true if this course format uses sections.
     *
     * @return bool
     */
    public function uses_sections() {
        return true;
    }

    /**
     * Returns true if this course format uses course index.
     *
     * @return bool
     */
    public function uses_course_index() {
        return true;
    }

    /**
     * Returns the display name of the given section that the course prefers.
     *
     * @param int|stdClass $section Section object from database or section number.
     * @return string Display name that the course format prefers.
     */
    public function get_section_name($section) {
        $section = $this->get_section($section);
        if ((string)$section->name !== '') {
            return format_string(
                $section->name,
                true,
                ['context' => context_course::instance($this->courseid)]
            );
        }
        return $this->get_default_section_name($section);
    }

    /**
     * Returns the default section name for the RPG course format.
     *
     * @param int|stdClass $section Section object from database or section number.
     * @return string The default value for the section name.
     */
    public function get_default_section_name($section) {
        $section = $this->get_section($section);
        if ($section->sectionnum == 0) {
            return get_string('section0name', 'format_rpg');
        }
        return get_string('newsection', 'format_rpg');
    }

    /**
     * Generate the title for this section page.
     *
     * @return string The page title.
     */
    public function page_title(): string {
        return get_string('sectionoutline');
    }

    /**
     * The URL to use for the specified course (with section).
     *
     * @param int|stdClass|null $section Section object or section number.
     * @param array $options Options for view URL.
     * @return moodle_url
     */
    public function get_view_url($section, $options = []) {
        $course = $this->get_course();
        $section = (is_null($section) || $section instanceof section_info)
            ? $section
            : $this->get_section($section, IGNORE_MISSING);

        if (array_key_exists('pagesectionid', $options)) {
            $modinfo = $this->get_modinfo();
            $pagesectionid = $options['pagesectionid'] ?? null;
            $pagesection = $pagesectionid ? $modinfo->get_section_info_by_id($pagesectionid, IGNORE_MISSING) : null;
        } else if (array_key_exists('sr', $options)) {
            $pagesection = !is_null($options['sr']) ? $this->get_section($options['sr'], IGNORE_MISSING) : null;
        } else if ($options['navigation'] ?? false) {
            $pagesection = ($section && $section->get_component_instance())
                ? $section->get_component_instance()->get_parent_section()
                : $section;
        } else {
            $pagesection = null;
        }

        if (is_null($pagesection)) {
            $url = new moodle_url('/course/view.php', ['id' => $course->id]);
        } else {
            $url = new moodle_url('/course/section.php', ['id' => $pagesection->id]);
        }

        if ($this->uses_sections() && $section && ($section->id != $pagesection?->id)) {
            $url->set_anchor('section-' . $section->section);
        }

        return $url;
    }

    /**
     * Returns information about AJAX support in this format.
     *
     * @return stdClass
     */
    public function supports_ajax() {
        $ajaxsupport = new stdClass();
        $ajaxsupport->capable = true;
        return $ajaxsupport;
    }

    /**
     * Whether this format supports reactive components.
     *
     * @return bool
     */
    public function supports_components() {
        return true;
    }

    /**
     * Loads all of the course sections into the navigation.
     *
     * @param global_navigation $navigation Global navigation object.
     * @param navigation_node $node The course node within the navigation.
     * @return void
     */
    public function extend_course_navigation($navigation, navigation_node $node) {
        global $PAGE;
        if ($navigation->includesectionnum === false) {
            $selectedsection = optional_param('section', null, PARAM_INT);
            if (
                $selectedsection !== null &&
                (!defined('AJAX_SCRIPT') || AJAX_SCRIPT == '0') &&
                $PAGE->url->compare(new moodle_url('/course/view.php'), URL_MATCH_BASE)
            ) {
                $navigation->includesectionnum = $selectedsection;
            }
        }

        parent::extend_course_navigation($navigation, $node);

        $modinfo = get_fast_modinfo($this->get_course());
        $sections = $modinfo->get_sections();
        if (!isset($sections[0])) {
            $section = $modinfo->get_section_info(0);
            $generalsection = $node->get($section->id, navigation_node::TYPE_SECTION);
            if ($generalsection) {
                $generalsection->remove();
            }
        }
    }

    /**
     * Returns the list of default blocks for newly created courses.
     *
     * @return array
     */
    public function get_default_blocks() {
        return [
            BLOCK_POS_LEFT => [],
            BLOCK_POS_RIGHT => [],
        ];
    }

    /**
     * Definitions of additional course-level format options.
     *
     * @param bool $foreditform Whether options are being requested for the edit form.
     * @return array
     */
    public function course_format_options($foreditform = false) {
        static $courseformatoptions = false;
        if ($courseformatoptions === false) {
            $courseconfig = get_config('moodlecourse');
            $courseformatoptions = [
                'hiddensections' => [
                    'default' => $courseconfig->hiddensections,
                    'type' => PARAM_INT,
                ],
                'defaultview' => [
                    'default' => self::VIEW_RPG,
                    'type' => PARAM_ALPHA,
                ],
                'defaultbiome' => [
                    'default' => self::BIOME_TOWN,
                    'type' => PARAM_ALPHA,
                ],
                'activityopenmode' => [
                    'default' => self::OPEN_MODAL,
                    'type' => PARAM_ALPHA,
                ],
            ];
        }

        if ($foreditform && !isset($courseformatoptions['defaultview']['label'])) {
            $hiddensectionslist = new choicelist();
            $hiddensectionslist->set_allow_empty(false);
            $hiddensectionslist->add_option(
                1,
                new lang_string('hiddensectionsinvisible'),
                ['description' => new lang_string('hiddensectionsinvisible_description')]
            );
            $hiddensectionslist->add_option(
                0,
                new lang_string('hiddensectionscollapsed'),
                ['description' => new lang_string('hiddensectionscollapsed_description')]
            );

            $courseformatoptionsedit = [
                'hiddensections' => [
                    'label' => new lang_string('hiddensections'),
                    'element_type' => 'choicedropdown',
                    'element_attributes' => [$hiddensectionslist],
                ],
                'defaultview' => [
                    'label' => new lang_string('defaultview', 'format_rpg'),
                    'element_type' => 'select',
                    'element_attributes' => [
                        [
                            self::VIEW_RPG => new lang_string('viewmode_rpg', 'format_rpg'),
                            self::VIEW_LIST => new lang_string('viewmode_list', 'format_rpg'),
                        ],
                    ],
                    'help' => 'defaultview',
                    'help_component' => 'format_rpg',
                ],
                'defaultbiome' => [
                    'label' => new lang_string('defaultbiome', 'format_rpg'),
                    'element_type' => 'select',
                    'element_attributes' => [
                        [
                            self::BIOME_TOWN => new lang_string('biome_town', 'format_rpg'),
                            self::BIOME_DUNGEON => new lang_string('biome_dungeon', 'format_rpg'),
                        ],
                    ],
                    'help' => 'defaultbiome',
                    'help_component' => 'format_rpg',
                ],
                'activityopenmode' => [
                    'label' => new lang_string('activityopenmode', 'format_rpg'),
                    'element_type' => 'select',
                    'element_attributes' => [
                        [
                            self::OPEN_MODAL => new lang_string('openmode_modal', 'format_rpg'),
                            self::OPEN_NEWTAB => new lang_string('openmode_newtab', 'format_rpg'),
                            self::OPEN_SAMEPAGE => new lang_string('openmode_samepage', 'format_rpg'),
                        ],
                    ],
                    'help' => 'activityopenmode',
                    'help_component' => 'format_rpg',
                ],
            ];

            $courseformatoptions = array_merge_recursive($courseformatoptions, $courseformatoptionsedit);
        }

        return $courseformatoptions;
    }

    /**
     * Definitions of additional section-level format options.
     *
     * @param bool $foreditform Whether options are being requested for the edit form.
     * @return array
     */
    public function section_format_options($foreditform = false) {
        static $sectionformatoptions = false;
        if ($sectionformatoptions === false) {
            $sectionformatoptions = [
                'biome' => [
                    'default' => self::BIOME_INHERIT,
                    'type' => PARAM_ALPHA,
                ],
            ];
        }

        if ($foreditform && !isset($sectionformatoptions['biome']['label'])) {
            $sectionformatoptionsedit = [
                'biome' => [
                    'label' => new lang_string('sectionbiome', 'format_rpg'),
                    'element_type' => 'select',
                    'element_attributes' => [
                        [
                            self::BIOME_INHERIT => new lang_string('biome_inherit', 'format_rpg'),
                            self::BIOME_TOWN => new lang_string('biome_town', 'format_rpg'),
                            self::BIOME_DUNGEON => new lang_string('biome_dungeon', 'format_rpg'),
                        ],
                    ],
                    'help' => 'sectionbiome',
                    'help_component' => 'format_rpg',
                ],
            ];
            $sectionformatoptions = array_merge_recursive($sectionformatoptions, $sectionformatoptionsedit);
        }

        return $sectionformatoptions;
    }

    /**
     * Adds format options elements to the course/section edit form.
     *
     * @param MoodleQuickForm $mform Form the elements are added to.
     * @param bool $forsection True if this is a section edit form.
     * @return array
     */
    public function create_edit_form_elements(&$mform, $forsection = false) {
        global $COURSE;
        $elements = parent::create_edit_form_elements($mform, $forsection);

        if (!$forsection && (empty($COURSE->id) || $COURSE->id == SITEID)) {
            $courseconfig = get_config('moodlecourse');
            $element = $mform->addElement('hidden', 'numsections');
            $mform->setType('numsections', PARAM_INT);
            $mform->setDefault('numsections', $courseconfig->numsections);
            array_unshift($elements, $element);
        }

        return $elements;
    }

    /**
     * Updates format options for a course.
     *
     * @param stdClass|array $data Form data.
     * @param stdClass|null $oldcourse Course object before update.
     * @return bool
     */
    public function update_course_format_options($data, $oldcourse = null) {
        $data = (array)$data;
        if ($oldcourse !== null) {
            $oldcourse = (array)$oldcourse;
            $options = $this->course_format_options();
            foreach ($options as $key => $unused) {
                if (!array_key_exists($key, $data) && array_key_exists($key, $oldcourse)) {
                    $data[$key] = $oldcourse[$key];
                }
            }
        }
        return $this->update_format_options($data);
    }

    /**
     * Whether this format allows deleting sections.
     *
     * @param int|stdClass|section_info $section Section to check.
     * @return bool
     */
    public function can_delete_section($section) {
        return true;
    }

    /**
     * Indicates whether the course format supports a news forum.
     *
     * @return bool
     */
    public function supports_news() {
        return true;
    }

    /**
     * Returns whether this course format allows stealth activity visibility.
     *
     * @param stdClass|cm_info|null $cm Course module.
     * @param stdClass|section_info $section Section.
     * @return bool
     */
    public function allow_stealth_module_visibility($cm, $section) {
        return !$section->section || $section->visible;
    }

    /**
     * Get the user preference name for the view mode of a course.
     *
     * @param int $courseid Course ID.
     * @return string
     */
    public static function get_view_preference_name(int $courseid): string {
        return 'format_rpg_view_' . $courseid;
    }

    /**
     * Determine the active view mode ('rpg' or 'list') for the current user in this course.
     *
     * @return string
     */
    public function get_active_view_mode(): string {
        $options = $this->get_format_options();
        $default = $options['defaultview'] ?? self::VIEW_RPG;
        if (!in_array($default, [self::VIEW_RPG, self::VIEW_LIST], true)) {
            $default = self::VIEW_RPG;
        }
        $pref = get_user_preferences(self::get_view_preference_name($this->courseid), $default);
        return in_array($pref, [self::VIEW_RPG, self::VIEW_LIST], true) ? $pref : $default;
    }

    /**
     * Resolve the biome for a specific section.
     *
     * @param section_info $section Section info.
     * @return string
     */
    public function get_section_biome(section_info $section): string {
        $sectionoptions = $this->get_format_options($section);
        $biome = $sectionoptions['biome'] ?? self::BIOME_INHERIT;
        if ($biome === self::BIOME_INHERIT || !in_array($biome, [self::BIOME_TOWN, self::BIOME_DUNGEON], true)) {
            $courseoptions = $this->get_format_options();
            $biome = $courseoptions['defaultbiome'] ?? self::BIOME_TOWN;
        }
        return in_array($biome, [self::BIOME_TOWN, self::BIOME_DUNGEON], true) ? $biome : self::BIOME_TOWN;
    }

    /**
     * Return the plugin configs for external functions.
     *
     * @return array
     */
    public function get_config_for_external() {
        return $this->get_format_options();
    }

    /**
     * Get the required javascript files for the course format.
     *
     * @return array
     */
    public function get_required_jsfiles(): array {
        return [];
    }

    /**
     * Whether this format supports linear navigation.
     *
     * @return bool
     */
    #[\Override]
    public static function uses_linear_navigation(): bool {
        return true;
    }
}

/**
 * Implements callback inplace_editable() allowing to edit section names in-place.
 *
 * @param string $itemtype Item type.
 * @param int $itemid Item ID.
 * @param mixed $newvalue New value.
 * @return inplace_editable|null
 */
function format_rpg_inplace_editable($itemtype, $itemid, $newvalue) {
    global $DB, $CFG;
    require_once($CFG->dirroot . '/course/lib.php');
    if ($itemtype === 'sectionname' || $itemtype === 'sectionnamenl') {
        $section = $DB->get_record_sql(
            'SELECT s.* FROM {course_sections} s JOIN {course} c ON s.course = c.id WHERE s.id = ? AND c.format = ?',
            [$itemid, 'rpg'],
            MUST_EXIST
        );
        return course_get_format($section->course)->inplace_editable_update_section_name($section, $itemtype, $newvalue);
    }
    return null;
}
