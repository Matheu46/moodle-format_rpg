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
 * Main entry point for the format_rpg interactive course map.
 *
 * @module     format_rpg/main
 * @copyright  2026 Matheus Mathias
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Modal from 'core/modal';
import Notification from 'core/notification';
import {getStrings} from 'core/str';
import Templates from 'core/templates';
import RpgGame from 'format_rpg/local/game';

/**
 * Load an image asynchronously.
 *
 * @param {string} src Image URL.
 * @returns {Promise<HTMLImageElement>}
 */
const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load asset: ${src}`));
    img.src = src;
});

/**
 * Open a Moodle Bootstrap 5 modal for the selected course activity.
 *
 * @param {Object} activity Activity payload from Moodle.
 * @param {Object} strings Localized status strings.
 * @returns {Promise<void>}
 */
const openActivityModal = async(activity, strings) => {
    const isLocked = activity.status === 'locked';
    const isCompleted = activity.status === 'completed';

    let statuslabel = strings.activityavailable;
    let statusbadge = 'text-bg-primary';
    if (isLocked) {
        statuslabel = strings.activitylocked;
        statusbadge = 'text-bg-secondary';
    } else if (isCompleted) {
        statuslabel = strings.activitycompleted;
        statusbadge = 'text-bg-success';
    }

    const body = await Templates.render('format_rpg/activity_modal', {
        name: activity.name,
        modplural: activity.modplural,
        description: activity.description,
        available: activity.available,
        availableinfo: activity.availableinfo,
        iscompleted: isCompleted,
        islocked: isLocked,
        statuslabel,
        statusbadge,
        url: activity.url,
    });

    await Modal.create({
        title: activity.name,
        body,
        show: true,
        removeOnClose: true,
    });
};

/**
 * Initialize the RPG course format app inside the given container element ID.
 *
 * @param {string} rootId Container element ID.
 */
export const init = (rootId) => {
    const root = document.getElementById(rootId);
    if (!root) {
        return;
    }

    const dataScript = root.querySelector('[data-region="map-data"]');
    const canvas = root.querySelector('[data-region="canvas"]');
    const areaTitle = root.querySelector('[data-region="area-title"]');
    const areaSelect = root.querySelector('[data-action="select-area"]');
    const prevBtn = root.querySelector('[data-action="prev-area"]');
    const nextBtn = root.querySelector('[data-action="next-area"]');
    const promptEl = root.querySelector('[data-region="interact-prompt"]');

    if (!dataScript || !canvas) {
        return;
    }

    let mapData;
    try {
        mapData = JSON.parse(dataScript.textContent);
    } catch (err) {
        Notification.exception(err);
        return;
    }

    if (!mapData.sections || mapData.sections.length === 0) {
        return;
    }

    const stringRequests = [
        {key: 'activityavailable', component: 'format_rpg'},
        {key: 'activitycompleted', component: 'format_rpg'},
        {key: 'activitylocked', component: 'format_rpg'},
        {key: 'sectionlocked', component: 'format_rpg'},
        {key: 'nosectionactivities', component: 'format_rpg'},
    ];

    Promise.all([
        loadImage(mapData.assets.town),
        loadImage(mapData.assets.dungeon),
        getStrings(stringRequests),
    ]).then(([townImg, dungeonImg, localized]) => {
        const strings = {
            activityavailable: localized[0],
            activitycompleted: localized[1],
            activitylocked: localized[2],
            sectionlocked: localized[3],
            nosectionactivities: localized[4],
        };

        const sheets = {
            town: townImg,
            dungeon: dungeonImg,
        };

        const updateHud = (index, section) => {
            if (areaTitle) {
                areaTitle.textContent = section.name;
            }
            if (areaSelect) {
                areaSelect.value = String(section.num);
            }
            if (prevBtn) {
                prevBtn.disabled = index <= 0;
            }
            if (nextBtn) {
                nextBtn.disabled = index >= mapData.sections.length - 1;
            }
        };

        const game = new RpgGame({
            canvas,
            sheets,
            sections: mapData.sections,
            strings,
            onSectionChange: updateHud,
            onInteract: (activity) => {
                openActivityModal(activity, strings).catch(Notification.exception);
            },
            onPromptChange: (text) => {
                if (!promptEl) {
                    return;
                }
                if (text) {
                    promptEl.textContent = text;
                    promptEl.classList.remove('d-none');
                } else {
                    promptEl.classList.add('d-none');
                }
            },
        });

        if (areaSelect) {
            areaSelect.addEventListener('change', (e) => {
                game.goToSectionNumber(e.target.value);
            });
        }
        if (prevBtn) {
            prevBtn.addEventListener('click', () => game.goToPrevious());
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => game.goToNext());
        }
        return undefined;
    }).catch(Notification.exception);
};
