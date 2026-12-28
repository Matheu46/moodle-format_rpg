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
 * External API to post a reply to a mod_forum discussion from the RPG Tavern Board.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class add_forum_reply extends external_api {
    /**
     * Define parameters for add_forum_reply.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'discussionid' => new external_value(PARAM_INT, 'Discussion ID'),
            'message' => new external_value(PARAM_RAW, 'Plain text reply message'),
        ]);
    }

    /**
     * Post a reply to a discussion and return the refreshed forum payload.
     *
     * @param int $cmid Course module ID.
     * @param int $discussionid Discussion ID.
     * @param string $message Reply body.
     * @return array
     */
    public static function execute(int $cmid, int $discussionid, string $message): array {
        global $CFG, $DB, $USER;

        require_once($CFG->dirroot . '/mod/forum/lib.php');
        require_once($CFG->libdir . '/completionlib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'discussionid' => $discussionid,
            'message' => $message,
        ]);

        $cleanmsg = trim($params['message']);
        if ($cleanmsg === '') {
            throw new invalid_parameter_exception('Reply message is required.');
        }

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'forum');
        $context = context_module::instance($cm->id);
        self::validate_context($context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $forum = $DB->get_record('forum', ['id' => $cm->instance], '*', MUST_EXIST);
        $discussion = $DB->get_record(
            'forum_discussions',
            ['id' => $params['discussionid'], 'forum' => $forum->id],
            '*',
            MUST_EXIST
        );

        if (!forum_user_can_post($forum, $discussion, $USER, $cm, $course, $context)) {
            throw new moodle_exception('nopostforum', 'forum');
        }

        $strre = get_string('re', 'forum');
        $subject = $discussion->name;
        if (strpos($subject, $strre) !== 0) {
            $subject = $strre . ' ' . $subject;
        }

        $post = new stdClass();
        $post->discussion = $discussion->id;
        $post->parent = $discussion->firstpost;
        $post->subject = $subject;
        $post->message = $cleanmsg;
        $post->messageformat = FORMAT_PLAIN;
        $post->messagetrust = trusttext_trusted($context);
        $post->itemid = 0;
        $post->attachments = 0;
        $post->isprivatereply = 0;
        $post->deleted = 0;

        $postid = forum_add_new_post($post, null);
        if (!$postid) {
            throw new moodle_exception('couldnotadd', 'forum');
        }

        $post->id = $postid;
        $event = \mod_forum\event\post_created::create([
            'context' => $context,
            'objectid' => $postid,
            'other' => [
                'discussionid' => $discussion->id,
                'forumid' => $forum->id,
                'forumtype' => $forum->type,
            ],
        ]);
        $event->add_record_snapshot('forum_posts', $post);
        $event->trigger();

        $completion = new completion_info($course);
        if ($completion->is_enabled($cm) && ($forum->completionreplies || $forum->completionposts)) {
            $completion->update_state($cm, COMPLETION_COMPLETE);
        }

        return get_forum::build_forum_payload($course, $forum, $cm, $context, (int)$discussion->id);
    }

    /**
     * Define return structure for add_forum_reply.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return get_forum::execute_returns();
    }
}
