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
 * External API to fetch a mod_forum activity as an in-game RPG Tavern Notice Board.
 *
 * @package    format_rpg
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_forum extends external_api {
    /**
     * Define parameters for get_forum.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'discussionid' => new external_value(PARAM_INT, 'Optional discussion ID to load posts for', VALUE_DEFAULT, 0),
        ]);
    }

    /**
     * Build the forum payload (discussions list + active discussion posts).
     *
     * @param \stdClass $course Course record.
     * @param \stdClass $forum Forum record.
     * @param \cm_info $cm Course module info.
     * @param context_module $context Module context.
     * @param int $discussionid Optional discussion ID to focus.
     * @return array
     */
    public static function build_forum_payload(
        \stdClass $course,
        \stdClass $forum,
        \cm_info $cm,
        context_module $context,
        int $discussionid = 0
    ): array {
        global $DB, $USER;

        $userfieldsapi = \core_user\fields::for_name();
        $userfields = $userfieldsapi->get_sql('u', false, '', '', false)->selects;

        // Fetch discussions (pinned first, then latest activity).
        $sql = "SELECT d.*,
                       (SELECT COUNT(p.id) - 1 FROM {forum_posts} p WHERE p.discussion = d.id) AS replies,
                       {$userfields}
                  FROM {forum_discussions} d
                  JOIN {user} u ON u.id = d.userid
                 WHERE d.forum = :forumid
              ORDER BY d.pinned DESC, d.timemodified DESC";
        $discrecords = $DB->get_records_sql($sql, ['forumid' => $forum->id], 0, 50);

        $discussions = [];
        $activedisc = null;
        foreach ($discrecords as $rec) {
            if ($discussionid > 0 && (int)$rec->id === $discussionid) {
                $activedisc = $rec;
            }
            $discussions[] = [
                'id' => (int)$rec->id,
                'name' => format_string($rec->name, true, ['context' => $context]),
                'author' => fullname($rec),
                'replies' => max(0, (int)$rec->replies),
                'pinned' => !empty($rec->pinned),
                'timemodified' => userdate($rec->timemodified, get_string('strftimedatetimeshort', 'langconfig')),
            ];
        }

        if (!$activedisc && !empty($discrecords)) {
            $activedisc = reset($discrecords);
        }

        $posts = [];
        $canreply = false;
        $activediscid = 0;

        if ($activedisc) {
            $activediscid = (int)$activedisc->id;
            $canreply = (bool)forum_user_can_post($forum, $activedisc, $USER, $cm, $course, $context);

            $postsql = "SELECT p.id, p.parent, p.subject, p.message, p.messageformat, p.created, p.userid,
                               {$userfields}
                          FROM {forum_posts} p
                          JOIN {user} u ON u.id = p.userid
                         WHERE p.discussion = :discussionid
                           AND p.deleted = 0
                      ORDER BY p.created ASC, p.id ASC";
            $postrecords = $DB->get_records_sql($postsql, ['discussionid' => $activediscid], 0, 100);

            foreach ($postrecords as $prec) {
                $msg = file_rewrite_pluginfile_urls(
                    $prec->message,
                    'pluginfile.php',
                    $context->id,
                    'mod_forum',
                    'post',
                    $prec->id
                );
                $msghtml = format_text($msg, $prec->messageformat, [
                    'context' => $context,
                    'overflowdiv' => true,
                ]);
                $posts[] = [
                    'id' => (int)$prec->id,
                    'isroot' => ((int)$prec->parent === 0),
                    'subject' => format_string($prec->subject, true, ['context' => $context]),
                    'messagehtml' => $msghtml,
                    'author' => fullname($prec),
                    'created' => userdate($prec->created, get_string('strftimedatetimeshort', 'langconfig')),
                ];
            }
        }

        $introhtml = '';
        if (!empty($forum->intro)) {
            $intro = file_rewrite_pluginfile_urls(
                $forum->intro,
                'pluginfile.php',
                $context->id,
                'mod_forum',
                'intro',
                null
            );
            $introhtml = format_text($intro, $forum->introformat, ['context' => $context]);
        }

        $canadddiscussion = (bool)forum_user_can_post_discussion($forum, null, -1, $cm, $context);

        return [
            'cmid' => (int)$cm->id,
            'title' => format_string($forum->name, true, ['context' => $context]),
            'introhtml' => $introhtml,
            'url' => $cm->url->out(false),
            'canadddiscussion' => $canadddiscussion,
            'canreply' => $canreply,
            'activediscussionid' => $activediscid,
            'discussions' => $discussions,
            'posts' => $posts,
        ];
    }

    /**
     * Fetch forum discussions and posts, triggering official forum_view().
     *
     * @param int $cmid Course module ID.
     * @param int $discussionid Optional discussion ID.
     * @return array
     */
    public static function execute(int $cmid, int $discussionid = 0): array {
        global $CFG, $DB;

        require_once($CFG->dirroot . '/mod/forum/lib.php');
        require_once($CFG->libdir . '/filelib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'discussionid' => $discussionid,
        ]);

        [$course, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'forum');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/forum:viewdiscussion', $context);

        if (!$cm->uservisible || !$cm->available) {
            throw new moodle_exception('activityiscurrentlyhidden');
        }

        $forum = $DB->get_record('forum', ['id' => $cm->instance], '*', MUST_EXIST);
        forum_view($forum, $course, $cm, $context);

        return self::build_forum_payload($course, $forum, $cm, $context, (int)$params['discussionid']);
    }

    /**
     * Define return structure for get_forum.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'title' => new external_value(PARAM_TEXT, 'Forum title'),
            'introhtml' => new external_value(PARAM_RAW, 'Formatted intro HTML'),
            'url' => new external_value(PARAM_URL, 'Direct activity URL'),
            'canadddiscussion' => new external_value(PARAM_BOOL, 'Whether user can start a new discussion'),
            'canreply' => new external_value(PARAM_BOOL, 'Whether user can reply to the active discussion'),
            'activediscussionid' => new external_value(PARAM_INT, 'Currently selected discussion ID'),
            'discussions' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_INT, 'Discussion ID'),
                    'name' => new external_value(PARAM_TEXT, 'Discussion subject'),
                    'author' => new external_value(PARAM_TEXT, 'Author name'),
                    'replies' => new external_value(PARAM_INT, 'Reply count'),
                    'pinned' => new external_value(PARAM_BOOL, 'Whether discussion is pinned'),
                    'timemodified' => new external_value(PARAM_TEXT, 'Formatted last activity time'),
                ])
            ),
            'posts' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_INT, 'Post ID'),
                    'isroot' => new external_value(PARAM_BOOL, 'Whether this is the opening post'),
                    'subject' => new external_value(PARAM_TEXT, 'Post subject'),
                    'messagehtml' => new external_value(PARAM_RAW, 'Formatted message HTML'),
                    'author' => new external_value(PARAM_TEXT, 'Author name'),
                    'created' => new external_value(PARAM_TEXT, 'Formatted creation time'),
                ])
            ),
        ]);
    }
}
