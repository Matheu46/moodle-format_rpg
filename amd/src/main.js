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

import Ajax from 'core/ajax';
import Modal from 'core/modal';
import ModalEvents from 'core/modal_events';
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
 * CSS injected into same-origin Moodle iframes to hide outer site chrome
 * (navbar, drawers, breadcrumbs, footer) and show only the activity content.
 */
const EMBED_CLEAN_CSS = `
    nav.navbar,
    .navbar.fixed-top,
    .drawer,
    .drawer-toggles,
    [data-region="drawer"],
    #page-header,
    .secondary-navigation,
    #page-footer,
    .btn-footer-popover,
    .activity-navigation,
    #page-navbar,
    .skip-main {
        display: none !important;
    }
    body {
        padding-top: 0 !important;
        margin: 0 !important;
    }
    #page-wrapper,
    #page,
    #page.drawers,
    #page.drawers .main-inner,
    #topofscroll,
    #region-main-box,
    #region-main {
        margin: 0 !important;
        padding-top: 0.5rem !important;
        max-width: 100% !important;
        width: 100% !important;
    }
`;

/**
 * Strip Moodle header/navbar/drawers/footer from a same-origin iframe on every load.
 *
 * @param {HTMLIFrameElement} iframe Target iframe element.
 */
const attachIframeCleaner = (iframe) => {
    const cleanAndReveal = () => {
        try {
            const doc = iframe.contentDocument;
            if (doc && doc.head) {
                let styleEl = doc.getElementById('format-rpg-embed-css');
                if (!styleEl) {
                    styleEl = doc.createElement('style');
                    styleEl.id = 'format-rpg-embed-css';
                    styleEl.textContent = EMBED_CLEAN_CSS;
                    doc.head.appendChild(styleEl);
                }
            }
        } catch (err) {
            // Cross-origin frame: skip cleanly and reveal as-is.
        }
        iframe.classList.add('is-ready');
    };

    iframe.addEventListener('load', cleanAndReveal);
};

/**
 * Open an in-game viewer modal for an activity:
 * - Native formatted HTML via AJAX for mod_page (triggers official page_view/completion).
 * - Embedded iframe inside an extra-large modal for other interactive Moodle modules.
 *
 * @param {Object} activity Activity payload from Moodle.
 * @param {Function} onCloseSync Callback invoked when the viewer modal closes.
 * @param {Function} onModalClosed Callback invoked to resume game input when closed.
 * @returns {Promise<void>}
 */
const openInGameViewer = async(activity, onCloseSync, onModalClosed) => {
    let bodyContext;
    let isNative = false;

    try {
        if (activity.modname === 'page') {
            const pageData = await Promise.resolve(Ajax.call([{
                methodname: 'format_rpg_get_page_content',
                args: {cmid: Number(activity.id)},
            }])[0]);
            isNative = true;
            bodyContext = {
                isnative: true,
                contenthtml: pageData.contenthtml,
                url: pageData.url || activity.url,
                title: pageData.title || activity.name,
            };
        } else {
            bodyContext = {
                isnative: false,
                contenthtml: '',
                url: activity.url,
                title: activity.name,
            };
        }

        const body = await Templates.render('format_rpg/activity_frame_modal', bodyContext);

        const modal = await Modal.create({
            title: activity.name,
            body,
            large: true,
            show: true,
            removeOnClose: true,
        });

        // Upgrade dialog to modal-xl and strip outer Moodle chrome inside the iframe.
        if (!isNative) {
            const rootEl = modal.getRoot()[0];
            const dialog = rootEl.querySelector('.modal-dialog');
            if (dialog) {
                dialog.classList.remove('modal-lg');
                dialog.classList.add('modal-xl');
            }
            const iframe = rootEl.querySelector('.format-rpg-iframe');
            if (iframe) {
                attachIframeCleaner(iframe);
            }
        }

        modal.getRoot().on(ModalEvents.hidden, () => {
            onModalClosed();
            onCloseSync();
        });
    } catch (err) {
        onModalClosed();
        throw err;
    }
};

/**
 * Open a Moodle Bootstrap 5 info/launch modal for the selected course activity.
 *
 * @param {Object} activity Activity payload from Moodle.
 * @param {Object} strings Localized status strings.
 * @param {string} openMode Course activityopenmode ('modal'|'newtab'|'samepage').
 * @param {Function} onStateSync Callback to refresh live course state.
 * @param {Function} onNewTabOpened Callback when user launches activity in a new tab.
 * @param {Function} setGamePaused Callback to pause/resume RPG input while modals are open.
 * @returns {Promise<void>}
 */
const openActivityModal = async(activity, strings, openMode, onStateSync, onNewTabOpened, setGamePaused) => {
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

    // External URLs frequently send X-Frame-Options: DENY, so prefer new tab even in modal mode.
    const effectiveMode = (openMode === 'modal' && activity.modname === 'url') ? 'newtab' : openMode;

    setGamePaused(true);
    let launchingViewer = false;

    try {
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
            useinmodal: effectiveMode === 'modal',
            usenewtab: effectiveMode === 'newtab',
            usesamepage: effectiveMode === 'samepage',
        });

        const modal = await Modal.create({
            title: activity.name,
            body,
            show: true,
            removeOnClose: true,
        });

        const modalRoot = modal.getRoot()[0];
        const launchBtn = modalRoot.querySelector('[data-action="launch-in-modal"]');
        if (launchBtn) {
            launchBtn.addEventListener('click', () => {
                launchingViewer = true;
                modal.getRoot().one(ModalEvents.hidden, () => {
                    openInGameViewer(activity, onStateSync, () => setGamePaused(false))
                        .catch(Notification.exception);
                });
                modal.hide();
            });
        }

        const newTabLink = modalRoot.querySelector('[data-action="launch-new-tab"]');
        if (newTabLink) {
            newTabLink.addEventListener('click', () => {
                modal.hide();
                onNewTabOpened();
            });
        }

        modal.getRoot().on(ModalEvents.hidden, () => {
            if (!launchingViewer) {
                setGamePaused(false);
            }
        });
    } catch (err) {
        setGamePaused(false);
        throw err;
    }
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
    const progressWrap = root.querySelector('[data-region="progress-wrap"]');
    const progressTrack = root.querySelector('[data-region="progress-track"]');
    const progressBar = root.querySelector('[data-region="progress-bar"]');
    const progressText = root.querySelector('[data-region="progress-text"]');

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

        let pendingTabSync = false;
        let syncInFlight = false;

        const updateProgressHud = (progress) => {
            if (!progress || !progress.enabled) {
                return;
            }
            if (progressWrap) {
                progressWrap.title = `${progress.completed} / ${progress.tracked}`;
            }
            if (progressTrack) {
                progressTrack.setAttribute('aria-valuenow', String(progress.percent));
            }
            if (progressBar) {
                progressBar.style.width = `${progress.percent}%`;
            }
            if (progressText) {
                progressText.textContent = `${progress.completed}/${progress.tracked}`;
            }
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

        let game;

        const refreshCourseState = () => {
            if (syncInFlight) {
                return;
            }
            syncInFlight = true;
            Promise.resolve(Ajax.call([{
                methodname: 'format_rpg_get_state',
                args: {courseid: Number(mapData.courseid)},
            }])[0]).then((res) => {
                if (!res || !res.statejson) {
                    return undefined;
                }
                const fresh = JSON.parse(res.statejson);
                if (fresh.sections && fresh.sections.length > 0) {
                    mapData.sections = fresh.sections;
                    if (fresh.activityopenmode) {
                        mapData.activityopenmode = fresh.activityopenmode;
                    }
                    if (fresh.progress) {
                        mapData.progress = fresh.progress;
                        updateProgressHud(fresh.progress);
                    }
                    if (game) {
                        game.refreshSections(fresh.sections);
                    }
                }
                return undefined;
            }).catch(() => {
                // Fail silently on background sync so gameplay is never interrupted.
            }).finally(() => {
                syncInFlight = false;
            });
        };

        const armNewTabSync = () => {
            pendingTabSync = true;
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && pendingTabSync) {
                pendingTabSync = false;
                refreshCourseState();
            }
        });
        window.addEventListener('focus', () => {
            if (pendingTabSync) {
                pendingTabSync = false;
                refreshCourseState();
            }
        });

        game = new RpgGame({
            canvas,
            sheets,
            sections: mapData.sections,
            strings,
            onSectionChange: updateHud,
            onInteract: (activity) => {
                const openMode = mapData.activityopenmode || 'modal';
                openActivityModal(
                    activity,
                    strings,
                    openMode,
                    refreshCourseState,
                    armNewTabSync,
                    (paused) => game.setPaused(paused)
                ).catch(Notification.exception);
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
