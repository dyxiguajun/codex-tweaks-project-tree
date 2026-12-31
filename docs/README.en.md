# Codex Project Tree

Group existing local Codex projects by their nearest registered parent directory. Collapse a whole branch, highlight the active project in blue, and drag a project with its descendants to reorder siblings. A blue line shows the drop position.

[中文](../README.md) · [Download ZIP](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases/latest/download/ct-project-tree.zip)

<img src="preview.png" alt="Synthetic sidebar showing a blue insertion line above Design Kit while moving Mobile" width="300">

## Install

1. Install [Codex Tweaks](https://github.com/codex-tweaks/codex-tweaks) and Node.js 22.13 or newer with `node:sqlite`, npm and npx.
2. In Packages, install the ZIP locally or use Git with the latest semantic version tag.

   ```text
   https://github.com/dyxiguajun/codex-tweaks-project-tree.git
   ```

3. Review `ct-project-tree`, build if prompted, approve the Node revision if you trust it, and enable the package. Connect to Codex via Codex Tweaks and group the sidebar by project. Disable any other project tree first.

No Cockpit Tools account or custom launcher is required. This is an unofficial API v3 package.

## Controls

Click a project to expand or collapse it. Drag a title to reorder siblings. Press Escape or drop outside the list to cancel. With a title focused, use **Alt + Shift + Up/Down** to move it or **Alt + Shift + Home** to reset that sibling group. Ordering affects only this local view. Files, project membership and conversations stay in place.

## Permissions

Codex Tweaks grants Node packages **full code execution as your OS user**. Review [the backend](../src/node.js) and [path matching](../src/hierarchy.js) before granting access. The implementation opens `$CODEX_HOME/.codex-global-state.sqlite` read-only, defaulting to `~/.codex`. It queries three project metadata settings and returns only IDs and parent links to the renderer. It does not scan workspace files, read API keys or chat bodies, or contact a network service. No runtime npm dependencies are required.

The renderer uses sidebar project labels, collapse and selection markers, and stores sibling IDs under `ct-project-tree:order:1` in local storage. Disabling removes the visual changes and listeners. Saved ranks persist.

## Compatibility

Built with Codex Tweaks 3.5.13 and tested with Node.js 26 on Windows using a read-only index and an isolated sidebar fixture. macOS is unverified. Remote and multi-root projects are excluded from automatic nesting. Paths are normalized without resolving symlinks. A hidden parent is skipped until visible again. Index and DOM changes in future Codex versions may require updates.

Run `node --test` for the backend tests. Build the repository root in Codex Tweaks. Released under the [MIT license](../LICENSE).
