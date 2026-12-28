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

use completion_info;
use context_module;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use invalid_parameter_exception;
use moodle_exception;
use stdClass;

/**
 * External API to start a new discussion in a mod_forum activity from the RPG Tavern Board.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class add_forum_discussion extends external_api {
    /**
     * Define parameters for add_forum_discussion.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'subject' => new external_value(PARAM_TEXT, 'Discussion subject'),
            'message' => new external_value(PARAM_RAW, 'Plain text message'),
        ]);
    }

    /**
     * Create a new forum discussion and return the updated forum payload.
     *
     * @param int $cmid Course module ID.
     * @param string $subject Discussion subject.
     * @param string $message Discussion message body.
     * @return array
     */
    public static function execute(int $cmid, string $subject, string $message): array {
        global $CFG, $DB;

        require_once($CFG->dirroot . '/mod/forum/lib.php');
        require_once($CFG->libdir . '/completionlib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'subject' => $subject,
            'message' => $message,
        ]);

        $cleansubject = trim($params['subject']);
        $cleanmsg = trim($params['message']);
        if ($cleansubject === '' || $cleanmsg === '') {
            throw new invalid_parameter_exception('Subject and message are required.');
        }

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'forum');
        $context = context_module::instance($cm->id);
        self::validate_context($context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $forum = $DB->get_record('forum', ['id' => $cm->instance], '*', MUST_EXIST);
        if (!forum_user_can_post_discussion($forum, null, -1, $cm, $context)) {
            throw new moodle_exception('cannotcreatediscussion', 'forum');
        }

        $discussion = new stdClass();
        $discussion->course = $course->id;
        $discussion->forum = $forum->id;
        $discussion->message = $cleanmsg;
        $discussion->messageformat = FORMAT_PLAIN;
        $discussion->messagetrust = trusttext_trusted($context);
        $discussion->itemid = 0;
        $discussion->groupid = -1;
        $discussion->mailnow = 0;
        $discussion->subject = $cleansubject;
        $discussion->name = $cleansubject;
        $discussion->timestart = 0;
        $discussion->timeend = 0;
        $discussion->timelocked = 0;
        $discussion->attachments = 0;
        $discussion->pinned = FORUM_DISCUSSION_UNPINNED;

        $discussionid = forum_add_discussion($discussion, null);
        if (!$discussionid) {
            throw new moodle_exception('couldnotadd', 'forum');
        }

        $discussion->id = $discussionid;
        $event = \mod_forum\event\discussion_created::create([
            'context' => $context,
            'objectid' => $discussionid,
            'other' => ['forumid' => $forum->id],
        ]);
        $event->add_record_snapshot('forum_discussions', $discussion);
        $event->trigger();

        $completion = new completion_info($course);
        if ($completion->is_enabled($cm) && ($forum->completiondiscussions || $forum->completionposts)) {
            $completion->update_state($cm, COMPLETION_COMPLETE);
        }

        return get_forum::build_forum_payload($course, $forum, $cm, $context, (int)$discussionid);
    }

    /**
     * Define return structure for add_forum_discussion.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return get_forum::execute_returns();
    }
}
