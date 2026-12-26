# RPG Course Format (`format_rpg`)

A Moodle 5.0+ course format that turns course navigation into an interactive top-down 2D RPG while keeping Moodle's native course editing experience intact.

## Inspiration & Credits

This plugin is inspired by the historical prototype [xow/moodle-format_rpg](https://github.com/xow/moodle-format_rpg) created by **John Okely (2015)** for Moodle 2.8.
It was rebuilt from scratch for **Moodle 5.0+** using `core_courseformat\base`, Mustache templates, Bootstrap 5 modals, native ES2015+ AMD modules, and real Moodle `modinfo` / completion integration.

## Features

- **Native Teacher Editing:** Turning editing mode on displays the standard Moodle course editor — no custom map editor required.
- **Fixed General Section (Section 0):** Section 0 stays pinned above the RPG map so announcements and general resources remain immediately accessible.
- **Interactive RPG Areas:** Course sections (`1..N`) become playable top-down 2D maps connected by portals and a quick area selector.
- **Live Moodle Integration:** Activities appear automatically as interactive NPCs/objects reflecting real availability (locked/available) and completion state.
- **Two Built-in Biomes:** Village (`Tiny Town`) and Dungeon (`Tiny Dungeon`), configurable at course level and overridable per section.
- **Accessible Fallback:** Students can switch between **RPG map view** and **Standard list view** at any time (saved per course in user preferences).
- **Keyboard & Pointer Controls:** Move with `WASD` / Arrow keys or by clicking/tapping tiles; interact by clicking an NPC/object or pressing `E` / `Enter` nearby.

## Assets Attribution

All visual tilesets and character sprites are CC0 (Public Domain) assets by **Kenney** (`Tiny Town` and `Tiny Dungeon`). See [ASSETS_ATTRIBUTION.md](ASSETS_ATTRIBUTION.md) for full details.

## Requirements

- Moodle 5.0+

## License

GNU GPL v3 or later — see http://www.gnu.org/copyleft/gpl.html
