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
import {add as addToast} from 'core/toast';
import RpgGame from 'format_rpg/local/game';
import {SRC_TILE_SIZE, getActivitySprite} from 'format_rpg/local/sprites';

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
 * (navbar, drawers, breadcrumbs, footer) and show only #page-content.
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
 * Draw an activity NPC's pixel-art portrait onto a small canvas inside an in-game overlay.
 *
 * @param {HTMLElement} container Overlay element containing [data-region="npc-portrait"].
 * @param {Object} sheets Loaded spritesheet images ({town, dungeon}).
 * @param {Object} activity Activity payload.
 * @param {Object|null} customSprite Optional sprite override from the map editor.
 */
const drawNpcPortrait = (container, sheets, activity, customSprite) => {
    const portraitCanvas = container.querySelector('[data-region="npc-portrait"]');
    if (!portraitCanvas) {
        return;
    }
    const sprite = customSprite || getActivitySprite(activity.modname, activity.status);
    const img = sheets[sprite.sheet];
    if (!img || !img.complete) {
        return;
    }
    const ctx = portraitCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, portraitCanvas.width, portraitCanvas.height);
    ctx.drawImage(
        img,
        sprite.col * SRC_TILE_SIZE,
        sprite.row * SRC_TILE_SIZE,
        SRC_TILE_SIZE,
        SRC_TILE_SIZE,
        0,
        0,
        portraitCanvas.width,
        portraitCanvas.height
    );
};

/**
 * Render and wire the in-game retro RPG dialogue UI for a mod_choice activity.
 *
 * @param {HTMLElement} overlay Overlay container inside .format-rpg-stage.
 * @param {Object} sheets Loaded spritesheets.
 * @param {Object} activity Activity payload.
 * @param {Object|null} customSprite Optional sprite override.
 * @param {Object} choiceData Choice payload returned by format_rpg_get_choice / submit_choice.
 * @param {Object} strings Localized UI strings.
 * @param {Function} closeOverlay Callback to close overlay and sync course state.
 * @returns {Promise<void>}
 */
const renderChoiceOverlay = async(overlay, sheets, activity, customSprite, choiceData, strings, closeOverlay) => {
    const html = await Templates.render('format_rpg/choice_modal', choiceData);
    overlay.innerHTML = html;
    overlay.classList.remove('is-centered', 'd-none');

    drawNpcPortrait(overlay, sheets, activity, customSprite);

    const closeBtn = overlay.querySelector('[data-action="close-overlay"]');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeOverlay);
    }

    const form = overlay.querySelector('[data-region="rpg-choice-form"]');
    if (!form) {
        return;
    }

    const updateSelectedStyles = () => {
        form.querySelectorAll('.format-rpg-rpg-option').forEach((label) => {
            const input = label.querySelector('input');
            label.classList.toggle('is-selected', Boolean(input && input.checked));
        });
    };
    form.addEventListener('change', updateSelectedStyles);

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const checked = Array.from(form.querySelectorAll('input[name="rpgchoiceopt"]:checked'))
            .map((el) => Number(el.value));

        if (checked.length === 0) {
            addToast(strings.choiceselectone, {type: 'warning'});
            return;
        }

        const submitBtn = form.querySelector('[data-action="submit-choice"]');
        if (submitBtn) {
            submitBtn.disabled = true;
        }

        Promise.resolve(Ajax.call([{
            methodname: 'format_rpg_submit_choice',
            args: {
                cmid: Number(choiceData.cmid),
                optionids: checked,
            },
        }])[0]).then((updated) => {
            addToast(strings.choicesaved, {type: 'success'});
            return renderChoiceOverlay(overlay, sheets, activity, customSprite, updated, strings, closeOverlay);
        }).catch((err) => {
            if (submitBtn) {
                submitBtn.disabled = false;
            }
            Notification.exception(err);
        });
    });
};

/**
 * Render and wire the in-game RPG Grimoire overlay for a mod_glossary activity.
 *
 * @param {HTMLElement} overlay Overlay container inside .format-rpg-stage.
 * @param {Object} sheets Loaded spritesheets.
 * @param {Object} activity Activity payload.
 * @param {Object|null} customSprite Optional sprite override.
 * @param {Object} glossaryData Glossary payload from format_rpg_get_glossary / add_glossary_entry.
 * @param {Object} strings Localized UI strings.
 * @param {Function} closeOverlay Callback to close overlay and sync course state.
 * @param {number|null} selectedId Optional entry ID to select initially.
 * @returns {Promise<void>}
 */
const renderGlossaryOverlay = async(
    overlay, sheets, activity, customSprite, glossaryData, strings, closeOverlay, selectedId = null
) => {
    const entries = glossaryData.entries || [];
    const html = await Templates.render('format_rpg/glossary_overlay', {
        ...glossaryData,
        hasentries: entries.length > 0,
    });
    overlay.innerHTML = html;
    overlay.classList.add('is-centered');
    overlay.classList.remove('d-none');

    drawNpcPortrait(overlay, sheets, activity, customSprite);

    const closeBtn = overlay.querySelector('[data-action="close-overlay"]');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeOverlay);
    }

    const listEl = overlay.querySelector('[data-region="glossary-list"]');
    const readerEl = overlay.querySelector('[data-region="glossary-reader"]');
    const formEl = overlay.querySelector('[data-region="glossary-form"]');
    const searchInput = overlay.querySelector('[data-action="glossary-search"]');
    const openFormBtn = overlay.querySelector('[data-action="glossary-open-form"]');
    const cancelFormBtn = overlay.querySelector('[data-action="glossary-cancel-form"]');

    const showEntry = (entryId) => {
        const entry = entries.find((item) => Number(item.id) === Number(entryId));
        if (!entry || !readerEl) {
            return;
        }
        if (formEl) {
            formEl.classList.add('d-none');
        }
        readerEl.classList.remove('d-none');

        readerEl.innerHTML = '';
        const heading = document.createElement('h4');
        heading.className = 'h5 fw-bold mb-1';
        heading.textContent = entry.concept;

        const meta = document.createElement('div');
        meta.className = 'format-rpg-grimoire-meta';
        meta.textContent = `${entry.author} · ${entry.timemodified}`;

        const defWrap = document.createElement('div');
        defWrap.innerHTML = entry.definitionhtml;

        readerEl.appendChild(heading);
        readerEl.appendChild(meta);
        readerEl.appendChild(defWrap);

        if (listEl) {
            listEl.querySelectorAll('.format-rpg-grimoire-item').forEach((btn) => {
                btn.classList.toggle('is-active', Number(btn.dataset.entryId) === Number(entry.id));
            });
        }
    };

    if (listEl) {
        listEl.querySelectorAll('.format-rpg-grimoire-item').forEach((btn) => {
            btn.addEventListener('click', () => showEntry(btn.dataset.entryId));
        });
    }

    if (entries.length > 0) {
        const initial = selectedId && entries.some((e) => Number(e.id) === Number(selectedId))
            ? selectedId
            : entries[0].id;
        showEntry(initial);
    }

    if (searchInput && listEl) {
        searchInput.addEventListener('input', () => {
            const q = searchInput.value.trim().toLowerCase();
            listEl.querySelectorAll('.format-rpg-grimoire-item').forEach((btn) => {
                const concept = (btn.dataset.concept || '').toLowerCase();
                btn.classList.toggle('d-none', q !== '' && !concept.includes(q));
            });
        });
    }

    if (openFormBtn && formEl && readerEl) {
        openFormBtn.addEventListener('click', () => {
            readerEl.classList.add('d-none');
            formEl.classList.remove('d-none');
            const conceptInput = formEl.querySelector('input[name="concept"]');
            if (conceptInput) {
                conceptInput.focus();
            }
        });
    }

    if (cancelFormBtn && formEl && readerEl) {
        cancelFormBtn.addEventListener('click', () => {
            formEl.classList.add('d-none');
            readerEl.classList.remove('d-none');
        });
    }

    if (formEl) {
        formEl.addEventListener('submit', (e) => {
            e.preventDefault();
            const concept = formEl.querySelector('input[name="concept"]').value.trim();
            const definition = formEl.querySelector('textarea[name="definition"]').value.trim();
            if (!concept || !definition) {
                return;
            }
            const submitBtn = formEl.querySelector('[data-action="glossary-submit-form"]');
            if (submitBtn) {
                submitBtn.disabled = true;
            }

            Promise.resolve(Ajax.call([{
                methodname: 'format_rpg_add_glossary_entry',
                args: {
                    cmid: Number(glossaryData.cmid),
                    concept,
                    definition,
                },
            }])[0]).then((updated) => {
                addToast(strings.glossarysaved, {type: 'success'});
                return renderGlossaryOverlay(
                    overlay, sheets, activity, customSprite, updated, strings, closeOverlay, updated.newentryid
                );
            }).catch((err) => {
                if (submitBtn) {
                    submitBtn.disabled = false;
                }
                Notification.exception(err);
            });
        });
    }
};

/**
 * Render and wire the in-game RPG Tavern Notice Board overlay for a mod_forum activity.
 *
 * @param {HTMLElement} overlay Overlay container inside .format-rpg-stage.
 * @param {Object} sheets Loaded spritesheets.
 * @param {Object} activity Activity payload.
 * @param {Object|null} customSprite Optional sprite override.
 * @param {Object} forumData Forum payload from format_rpg_get_forum / add_forum_*.
 * @param {Object} strings Localized UI strings.
 * @param {Function} closeOverlay Callback to close overlay and sync course state.
 * @returns {Promise<void>}
 */
const renderForumOverlay = async(overlay, sheets, activity, customSprite, forumData, strings, closeOverlay) => {
    const discussions = (forumData.discussions || []).map((d) => ({
        ...d,
        isactive: Number(d.id) === Number(forumData.activediscussionid),
    }));

    const html = await Templates.render('format_rpg/forum_overlay', {
        ...forumData,
        discussions,
        hasdiscussions: discussions.length > 0,
    });
    overlay.innerHTML = html;
    overlay.classList.add('is-centered');
    overlay.classList.remove('d-none');

    drawNpcPortrait(overlay, sheets, activity, customSprite);

    const closeBtn = overlay.querySelector('[data-action="close-overlay"]');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeOverlay);
    }

    const listEl = overlay.querySelector('[data-region="forum-discussion-list"]');
    const threadView = overlay.querySelector('[data-region="forum-thread-view"]');
    const newForm = overlay.querySelector('[data-region="forum-new-form"]');
    const replyForm = overlay.querySelector('[data-region="forum-reply-form"]');
    const openNewBtn = overlay.querySelector('[data-action="forum-open-new"]');
    const cancelNewBtn = overlay.querySelector('[data-action="forum-cancel-new"]');

    // Switch discussion topic.
    if (listEl) {
        listEl.querySelectorAll('[data-discussion-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const discId = Number(btn.dataset.discussionId);
                Promise.resolve(Ajax.call([{
                    methodname: 'format_rpg_get_forum',
                    args: {
                        cmid: Number(forumData.cmid),
                        discussionid: discId,
                    },
                }])[0]).then((updated) => renderForumOverlay(
                    overlay, sheets, activity, customSprite, updated, strings, closeOverlay
                )).catch(Notification.exception);
            });
        });
    }

    // Open / cancel new discussion form.
    if (openNewBtn && newForm && threadView) {
        openNewBtn.addEventListener('click', () => {
            threadView.classList.add('d-none');
            newForm.classList.remove('d-none');
            const subj = newForm.querySelector('input[name="subject"]');
            if (subj) {
                subj.focus();
            }
        });
    }
    if (cancelNewBtn && newForm && threadView) {
        cancelNewBtn.addEventListener('click', () => {
            newForm.classList.add('d-none');
            threadView.classList.remove('d-none');
        });
    }

    // Submit new discussion.
    if (newForm) {
        newForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const subject = newForm.querySelector('input[name="subject"]').value.trim();
            const message = newForm.querySelector('textarea[name="message"]').value.trim();
            if (!subject || !message) {
                return;
            }
            const submitBtn = newForm.querySelector('[data-action="forum-submit-new"]');
            if (submitBtn) {
                submitBtn.disabled = true;
            }
            Promise.resolve(Ajax.call([{
                methodname: 'format_rpg_add_forum_discussion',
                args: {
                    cmid: Number(forumData.cmid),
                    subject,
                    message,
                },
            }])[0]).then((updated) => {
                addToast(strings.forumpostcreated, {type: 'success'});
                return renderForumOverlay(overlay, sheets, activity, customSprite, updated, strings, closeOverlay);
            }).catch((err) => {
                if (submitBtn) {
                    submitBtn.disabled = false;
                }
                Notification.exception(err);
            });
        });
    }

    // Submit reply to active discussion.
    if (replyForm && forumData.activediscussionid) {
        replyForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const message = replyForm.querySelector('textarea[name="message"]').value.trim();
            if (!message) {
                return;
            }
            const submitBtn = replyForm.querySelector('[data-action="forum-submit-reply"]');
            if (submitBtn) {
                submitBtn.disabled = true;
            }
            Promise.resolve(Ajax.call([{
                methodname: 'format_rpg_add_forum_reply',
                args: {
                    cmid: Number(forumData.cmid),
                    discussionid: Number(forumData.activediscussionid),
                    message,
                },
            }])[0]).then((updated) => {
                addToast(strings.forumreplysent, {type: 'success'});
                return renderForumOverlay(overlay, sheets, activity, customSprite, updated, strings, closeOverlay);
            }).catch((err) => {
                if (submitBtn) {
                    submitBtn.disabled = false;
                }
                Notification.exception(err);
            });
        });
    }
};

/**
 * Render and wire the in-game RPG Quest Scroll overlay for a mod_assign activity.
 *
 * @param {HTMLElement} overlay Overlay container inside .format-rpg-stage.
 * @param {Object} sheets Loaded spritesheets.
 * @param {Object} activity Activity payload.
 * @param {Object|null} customSprite Optional sprite override.
 * @param {Object} assignData Assignment payload from format_rpg_get_assign / submit_assign.
 * @param {Object} strings Localized UI strings.
 * @param {Function} closeOverlay Callback to close overlay and sync course state.
 * @param {Function} openFullIframe Callback to switch to the full clean iframe modal.
 * @returns {Promise<void>}
 */
const renderAssignOverlay = async(
    overlay, sheets, activity, customSprite, assignData, strings, closeOverlay, openFullIframe
) => {
    const html = await Templates.render('format_rpg/assign_overlay', assignData);
    overlay.innerHTML = html;
    overlay.classList.add('is-centered');
    overlay.classList.remove('d-none');

    drawNpcPortrait(overlay, sheets, activity, customSprite);

    const closeBtn = overlay.querySelector('[data-action="close-overlay"]');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeOverlay);
    }

    const openFullBtn = overlay.querySelector('[data-action="assign-open-full"]');
    if (openFullBtn) {
        openFullBtn.addEventListener('click', () => {
            openFullIframe();
        });
    }

    const formEl = overlay.querySelector('[data-region="rpg-assign-form"]');
    if (formEl) {
        formEl.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = formEl.querySelector('textarea[name="text"]').value.trim();
            if (!text) {
                return;
            }
            const submitBtn = formEl.querySelector('[data-action="assign-submit"]');
            if (submitBtn) {
                submitBtn.disabled = true;
            }
            Promise.resolve(Ajax.call([{
                methodname: 'format_rpg_submit_assign',
                args: {
                    cmid: Number(assignData.cmid),
                    text,
                },
            }])[0]).then((updated) => {
                addToast(strings.assignsaved, {type: 'success'});
                return renderAssignOverlay(
                    overlay, sheets, activity, customSprite, updated, strings, closeOverlay, openFullIframe
                );
            }).catch((err) => {
                if (submitBtn) {
                    submitBtn.disabled = false;
                }
                Notification.exception(err);
            });
        });
    }
};

/**
 * Open an in-game iframe viewer modal for complex Moodle modules.
 *
 * @param {Object} activity Activity payload from Moodle.
 * @param {Function} onCloseSync Callback invoked when the viewer modal closes.
 * @param {Function} onModalClosed Callback invoked to resume game input when closed.
 * @returns {Promise<void>}
 */
const openIframeViewerModal = async(activity, onCloseSync, onModalClosed) => {
    try {
        const body = await Templates.render('format_rpg/activity_frame_modal', {
            isnative: false,
            contenthtml: '',
            url: activity.url,
            title: activity.name,
        });

        const modal = await Modal.create({
            title: activity.name,
            body,
            large: true,
            show: true,
            removeOnClose: true,
        });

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
                    openIframeViewerModal(activity, onStateSync, () => setGamePaused(false))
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
    const overlayEl = root.querySelector('[data-region="game-overlay"]');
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
        {key: 'choicesaved', component: 'format_rpg'},
        {key: 'choiceselectone', component: 'format_rpg'},
        {key: 'glossarysaved', component: 'format_rpg'},
        {key: 'forumpostcreated', component: 'format_rpg'},
        {key: 'forumreplysent', component: 'format_rpg'},
        {key: 'assignsaved', component: 'format_rpg'},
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
            choicesaved: localized[5],
            choiceselectone: localized[6],
            glossarysaved: localized[7],
            forumpostcreated: localized[8],
            forumreplysent: localized[9],
            assignsaved: localized[10],
        };

        const sheets = {
            town: townImg,
            dungeon: dungeonImg,
        };

        let pendingTabSync = false;
        let syncInFlight = false;
        let overlayOpen = false;
        let game;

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

        const closeOverlay = () => {
            if (!overlayEl || !overlayOpen) {
                return;
            }
            overlayOpen = false;
            overlayEl.classList.add('d-none');
            overlayEl.classList.remove('is-centered');
            overlayEl.innerHTML = '';
            if (game) {
                game.setPaused(false);
            }
            canvas.focus();
            refreshCourseState();
        };

        const findEntitySprite = (activityId) => {
            if (!game || !game.map || !game.map.entities) {
                return null;
            }
            const ent = game.map.entities.find((e) => Number(e.activity.id) === Number(activityId));
            return ent ? ent.sprite : null;
        };

        const openInGameOverlay = async(activity) => {
            if (!overlayEl) {
                return;
            }
            const customSprite = findEntitySprite(activity.id);
            overlayOpen = true;
            game.setPaused(true);

            try {
                if (activity.modname === 'choice') {
                    const choiceData = await Promise.resolve(Ajax.call([{
                        methodname: 'format_rpg_get_choice',
                        args: {cmid: Number(activity.id)},
                    }])[0]);
                    await renderChoiceOverlay(overlayEl, sheets, activity, customSprite, choiceData, strings, closeOverlay);
                    return;
                }

                if (activity.modname === 'page') {
                    const pageData = await Promise.resolve(Ajax.call([{
                        methodname: 'format_rpg_get_page_content',
                        args: {cmid: Number(activity.id)},
                    }])[0]);
                    const html = await Templates.render('format_rpg/page_overlay', {
                        title: pageData.title || activity.name,
                        contenthtml: pageData.contenthtml,
                        url: pageData.url || activity.url,
                    });
                    overlayEl.innerHTML = html;
                    overlayEl.classList.add('is-centered');
                    overlayEl.classList.remove('d-none');
                    drawNpcPortrait(overlayEl, sheets, activity, customSprite);

                    const closeBtn = overlayEl.querySelector('[data-action="close-overlay"]');
                    if (closeBtn) {
                        closeBtn.addEventListener('click', closeOverlay);
                    }
                    return;
                }

                if (activity.modname === 'label') {
                    const html = await Templates.render('format_rpg/label_overlay', {
                        title: activity.name,
                        contenthtml: activity.contenthtml || activity.description,
                    });
                    overlayEl.innerHTML = html;
                    overlayEl.classList.remove('is-centered', 'd-none');
                    drawNpcPortrait(overlayEl, sheets, activity, customSprite);

                    const closeBtn = overlayEl.querySelector('[data-action="close-overlay"]');
                    if (closeBtn) {
                        closeBtn.addEventListener('click', closeOverlay);
                    }
                    return;
                }

                if (activity.modname === 'glossary') {
                    const glossaryData = await Promise.resolve(Ajax.call([{
                        methodname: 'format_rpg_get_glossary',
                        args: {cmid: Number(activity.id)},
                    }])[0]);
                    await renderGlossaryOverlay(
                        overlayEl, sheets, activity, customSprite, glossaryData, strings, closeOverlay
                    );
                    return;
                }

                if (activity.modname === 'forum') {
                    const forumData = await Promise.resolve(Ajax.call([{
                        methodname: 'format_rpg_get_forum',
                        args: {cmid: Number(activity.id), discussionid: 0},
                    }])[0]);
                    await renderForumOverlay(
                        overlayEl, sheets, activity, customSprite, forumData, strings, closeOverlay
                    );
                    return;
                }

                if (activity.modname === 'url') {
                    const urlData = await Promise.resolve(Ajax.call([{
                        methodname: 'format_rpg_get_url',
                        args: {cmid: Number(activity.id)},
                    }])[0]);
                    const html = await Templates.render('format_rpg/url_overlay', urlData);
                    overlayEl.innerHTML = html;
                    overlayEl.classList.remove('is-centered', 'd-none');
                    drawNpcPortrait(overlayEl, sheets, activity, customSprite);

                    const closeBtn = overlayEl.querySelector('[data-action="close-overlay"]');
                    if (closeBtn) {
                        closeBtn.addEventListener('click', closeOverlay);
                    }
                    const visitLink = overlayEl.querySelector('[data-action="visit-external-url"]');
                    if (visitLink) {
                        visitLink.addEventListener('click', () => {
                            armNewTabSync();
                        });
                    }
                    return;
                }

                if (activity.modname === 'assign') {
                    const assignData = await Promise.resolve(Ajax.call([{
                        methodname: 'format_rpg_get_assign',
                        args: {cmid: Number(activity.id)},
                    }])[0]);
                    const openFullIframe = () => {
                        overlayOpen = false;
                        overlayEl.classList.add('d-none');
                        overlayEl.classList.remove('is-centered');
                        overlayEl.innerHTML = '';
                        openIframeViewerModal(activity, refreshCourseState, () => game.setPaused(false))
                            .catch(Notification.exception);
                    };
                    await renderAssignOverlay(
                        overlayEl, sheets, activity, customSprite, assignData, strings, closeOverlay, openFullIframe
                    );
                }
            } catch (err) {
                closeOverlay();
                Notification.exception(err);
            }
        };

        // Close in-game overlay with Escape or clicking the dimmed backdrop.
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlayOpen) {
                e.preventDefault();
                closeOverlay();
            }
        });
        if (overlayEl) {
            overlayEl.addEventListener('click', (e) => {
                if (e.target === overlayEl && overlayOpen) {
                    closeOverlay();
                }
            });
        }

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
                const isInGameNative = (
                    activity.modname === 'choice' ||
                    activity.modname === 'page' ||
                    activity.modname === 'label' ||
                    activity.modname === 'glossary' ||
                    activity.modname === 'forum' ||
                    activity.modname === 'url' ||
                    activity.modname === 'assign'
                );

                // Open native RPG modules directly inside the live map stage!
                if (openMode === 'modal' && activity.available && isInGameNative && overlayEl) {
                    openInGameOverlay(activity).catch(Notification.exception);
                    return;
                }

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
                closeOverlay();
                game.goToSectionNumber(e.target.value);
            });
        }
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                closeOverlay();
                game.goToPrevious();
            });
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                closeOverlay();
                game.goToNext();
            });
        }
        return undefined;
    }).catch(Notification.exception);
};
