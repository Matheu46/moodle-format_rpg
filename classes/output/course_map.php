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

namespace format_rpg\output;

use completion_info;
use context_course;
use format_rpg;
use renderable;
use renderer_base;
use stdClass;
use templatable;

/**
 * Renderable data provider for the RPG interactive course map.
 *
 * Extracts visible sections (1..N), course modules, availability, and completion
 * state from Moodle's modinfo and completion APIs and passes them as JSON to the
 * Canvas 2D AMD game engine.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class course_map implements renderable, templatable {
    /** @var format_rpg Course format instance. */
    protected format_rpg $format;

    /**
     * Constructor.
     *
     * @param format_rpg $format Course format instance.
     */
    public function __construct(format_rpg $format) {
        $this->format = $format;
    }

    /**
     * Build the full serializable payload for the RPG course map.
     *
     * Shared by template rendering and the format_rpg_get_state Web Service.
     *
     * @param renderer_base $output Renderer instance.
     * @return array
     */
    public function build_payload(renderer_base $output): array {
        global $DB, $USER;

        $course = $this->format->get_course();
        $courseoptions = $this->format->get_format_options();
        $openmode = $courseoptions['activityopenmode'] ?? format_rpg::OPEN_MODAL;
        if (!in_array($openmode, [format_rpg::OPEN_MODAL, format_rpg::OPEN_NEWTAB, format_rpg::OPEN_SAMEPAGE], true)) {
            $openmode = format_rpg::OPEN_MODAL;
        }

        $modinfo = get_fast_modinfo($course);
        $completion = new completion_info($course);
        $completionenabled = $completion->is_enabled();
        $coursecontext = context_course::instance($course->id);

        // Load any custom teacher-designed maps for this course keyed by sectionid.
        $custommaps = [];
        $maprecords = $DB->get_records('format_rpg_maps', ['courseid' => $course->id]);
        foreach ($maprecords as $rec) {
            $decoded = json_decode($rec->mapjson, true);
            if (is_array($decoded)) {
                $custommaps[(int)$rec->sectionid] = $decoded;
            }
        }

        $sectionsdata = [];
        $totaltracked = 0;
        $totalcompleted = 0;

        $allsections = $modinfo->get_section_info_all();
        $cmsbysection = $modinfo->get_sections();

        foreach ($allsections as $sectionnum => $sectioninfo) {
            // Section 0 is rendered as a fixed Moodle strip above the RPG map.
            if ((int)$sectionnum === 0) {
                continue;
            }
            // Skip delegated sections (subsections) or completely hidden sections.
            if ($sectioninfo->is_delegated()) {
                continue;
            }
            if (!$sectioninfo->uservisible && empty($sectioninfo->availableinfo)) {
                continue;
            }

            $activities = [];
            $sectioncmids = $cmsbysection[$sectionnum] ?? [];

            foreach ($sectioncmids as $cmid) {
                $cm = $modinfo->get_cm($cmid);
                if (!$cm->uservisible && empty($cm->availableinfo)) {
                    continue;
                }
                if ($cm->deletioninprogress) {
                    continue;
                }

                $iscompleted = false;
                $istracked = false;
                if ($completionenabled && $completion->is_enabled($cm) != COMPLETION_TRACKING_NONE) {
                    $istracked = true;
                    $totaltracked++;
                    $compdata = $completion->get_data($cm, true, $USER->id);
                    $state = (int)$compdata->completionstate;
                    if ($state === COMPLETION_COMPLETE || $state === COMPLETION_COMPLETE_PASS) {
                        $iscompleted = true;
                        $totalcompleted++;
                    }
                }

                $available = (bool)($cm->uservisible && $cm->available);
                $availableinfo = '';
                if (!$available && !empty($cm->availableinfo)) {
                    $availableinfo = \core_availability\info::format_info($cm->availableinfo, $course);
                    $availableinfo = trim(strip_tags($availableinfo));
                }

                $description = '';
                $contenthtml = '';
                if ($cm->modname === 'label' && !empty($cm->content)) {
                    $contenthtml = (string)$cm->get_formatted_content(['overflowdiv' => false]);
                    $description = trim(strip_tags($contenthtml));
                } else if ($cm->showdescription && !empty($cm->content)) {
                    $description = trim(strip_tags($cm->get_formatted_content(['overflowdiv' => false])));
                }

                $status = 'available';
                if (!$available) {
                    $status = 'locked';
                } else if ($iscompleted) {
                    $status = 'completed';
                }

                $activities[] = [
                    'id' => (int)$cm->id,
                    'name' => (string)$cm->get_formatted_name(),
                    'modname' => (string)$cm->modname,
                    'modplural' => (string)$cm->modfullname,
                    'url' => ($available && $cm->url) ? $cm->url->out(false) : '',
                    'description' => $description,
                    'contenthtml' => $contenthtml,
                    'available' => $available,
                    'availableinfo' => $availableinfo,
                    'istracked' => $istracked,
                    'completed' => $iscompleted,
                    'status' => $status,
                ];
            }

            $secavailable = (bool)($sectioninfo->uservisible && $sectioninfo->available);
            $secavailableinfo = '';
            if (!$secavailable && !empty($sectioninfo->availableinfo)) {
                $secavailableinfo = \core_availability\info::format_info($sectioninfo->availableinfo, $course);
                $secavailableinfo = trim(strip_tags($secavailableinfo));
            }

            $summary = '';
            if (!empty($sectioninfo->summary)) {
                $summary = trim(strip_tags(format_text(
                    $sectioninfo->summary,
                    $sectioninfo->summaryformat,
                    ['context' => $coursecontext]
                )));
            }

            $sectionsdata[] = [
                'id' => (int)$sectioninfo->id,
                'num' => (int)$sectionnum,
                'name' => $this->format->get_section_name($sectioninfo),
                'summary' => $summary,
                'biome' => $this->format->get_section_biome($sectioninfo),
                'available' => $secavailable,
                'availableinfo' => $secavailableinfo,
                'iscurrent' => ((int)$course->marker === (int)$sectionnum),
                'activities' => $activities,
                'custommap' => $custommaps[(int)$sectioninfo->id] ?? null,
            ];
        }

        $progresspercent = $totaltracked > 0 ? (int)round(($totalcompleted / $totaltracked) * 100) : 0;

        $payload = [
            'courseid' => (int)$course->id,
            'coursename' => format_string($course->fullname, true, ['context' => $coursecontext]),
            'activityopenmode' => $openmode,
            'assets' => [
                'town' => $output->image_url('assets/tiny_town', 'format_rpg')->out(false),
                'dungeon' => $output->image_url('assets/tiny_dungeon', 'format_rpg')->out(false),
            ],
            'progress' => [
                'enabled' => (bool)$completionenabled,
                'tracked' => $totaltracked,
                'completed' => $totalcompleted,
                'percent' => $progresspercent,
            ],
            'sections' => $sectionsdata,
        ];

        return $payload;
    }

    /**
     * Export data for the course_map template.
     *
     * @param renderer_base $output Renderer instance.
     * @return stdClass
     */
    public function export_for_template(renderer_base $output): stdClass {
        $payload = $this->build_payload($output);

        $data = new stdClass();
        $data->hassections = !empty($payload['sections']);
        $data->sections = $payload['sections'];
        $data->hasprogress = ($payload['progress']['enabled'] && $payload['progress']['tracked'] > 0);
        $data->progresscompleted = $payload['progress']['completed'];
        $data->progresstracked = $payload['progress']['tracked'];
        $data->progresspercent = $payload['progress']['percent'];
        $data->mapdatajson = json_encode($payload, JSON_UNESCAPED_UNICODE);

        return $data;
    }
}
