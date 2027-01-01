# Codex Project Tree

Group local Codex projects by folder. Add `Workspace/Website` and `Workspace/Mobile` and you can collapse the whole workspace, even if its parent was never added as a project.

**[Download the ZIP](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases/latest/download/ct-project-tree.zip)** · [Releases and checksums](https://github.com/dyxiguajun/codex-tweaks-project-tree/releases) · [中文](../README.md)

<img src="preview.png" alt="Sample project sidebar with a Workspace folder, an Apps group and Website highlighted." width="318">

The preview uses the actual renderer with fictional projects and a sample conversation.

## Install

This third-party [Codex Tweaks](https://github.com/codex-tweaks/codex-tweaks) API v3 package needs Node.js 22.13 or later with `node:sqlite`, npm and npx. No additional launcher or service is required.

1. In Codex Tweaks, open Packages and install `ct-project-tree.zip` locally. For Git updates, choose Install from Git and select the latest stable version tag from this repository.

   ```text
   https://github.com/dyxiguajun/codex-tweaks-project-tree.git
   ```

2. Build `ct-project-tree` when prompted. Review the code, grant Node access to the exact build you trust and enable the package. Use only one project tree at a time.
3. Connect Tweaks to Codex. Group the sidebar by project and show more projects if needed. Automatic folders are on by default.

**Start a chat in a parent folder** with the **+** button next to a folder on Mac, even when collapsed. Codex may ask to add that folder as a project. Click the folder name or icon to expand or collapse it. A visible native project keeps its own new chat control. On other platforms, add the parent as a local project first. The package never sends a message, imports chats or moves files.

## Controls

- Click a group or use Enter, Space, Left or Right to collapse or expand it. The count includes loaded descendants.
- Drag a project title among siblings. A parent moves with its children. Press Escape or release outside the list to cancel.
- Focus a project and use Alt / Option + Shift + Up or Down to move it. Alt / Option + Shift + Home resets sibling order.
- **Settings → Project Tree** shows index and sidebar counts. Turn off automatic folders to keep only real project parents. The tree still works if the settings adapter is unavailable.
- Disabling the package restores native presentation and keeps your local preferences.

## If the list stays flat

Check the connection, Node authorization and `CODEX_HOME`. Expand the project list. The visible window refreshes roughly every four seconds and retries a busy index.

Grouping requires separate child branches. Single-branch chains are compressed. Drive and share roots, home and its ancestors, top-level Desktop, Documents and Downloads in home, and hidden paths are skipped for automatic headings. Existing projects retain their hierarchy. Indentation is capped at five levels. Remote rows are left alone, multi-root projects use a shared path, and distinct IDs at the same path remain separate. Use Codex to locate filtered or archived conversations.

## Updates and rollback

Use the Tweaks Git updater to select a newer or older stable tag. For manual installations, keep the previous ZIP and back up any local edits. If the host rejects a duplicate package, disable and remove the backed-up copy in the package manager before installing the desired ZIP. Rebuild and review Node access again when prompted.

## Permissions and privacy

**Node authorization grants full local execution as your user.** Review the [backend](../src/node.js), [folder matching](../src/workspace.js) and [renderer](../src/index.js) before granting access.

- The backend reads local projects, order and ID aliases in `.codex-global-state.sqlite` and project fields in the `projects` and `project_roots` tables of `state_5.sqlite`. Either index can work alone. It uses an absolute `CODEX_HOME` or defaults to `~/.codex`. On macOS and Linux it checks one symlink hop at registered roots under home and only accepts targets under home.
- On Mac, clicking + rechecks the folder ID against the index and hands the directory to `com.openai.codex` through `/usr/bin/open`. The page cannot supply paths or commands. Codex may register that project. Optional private `folders.json` accepts arrays of absolute paths in `keepFolders` for single-branch groups and `auxiliaryRoots` for extra workspace roots ignored when grouping.
- The UI receives IDs, aliases, parent relationships, folder labels and button availability. It uses sidebar titles, selection and collapse markers. Preferences, disclosure state and ordering are stored locally under `ct-project-tree:` keys.
- Set `"registeredOnly": true` in private `folders.json` for a hierarchy of registered projects only. On Mac, an optional private `library.json` enables [folder shortcuts](folder-view.md). Only this mode checks the listed local chat IDs, names, archived flags and project assignments. The sidebar receives the shortcut IDs and labels. Clicking a filed chat opens the original chat through the Mac handler without changing its permissions or workspace. Disable automatic grouping to show the original rows.
- No directory scans, message body or credential access, model requests, runtime networking or third-party runtime packages. Installation and compiler downloads may need a connection.

## Compatibility and development

Targets Codex Tweaks API v3. Browser interactions were tested in an isolated Chrome sidebar on macOS. Tests cover Windows paths and UNC shares. These checks do not certify every desktop host or screen reader. Tab order depends on renderer support for CSS reading-flow.

See [tests and packaging](https://github.com/dyxiguajun/codex-tweaks-project-tree/tree/main/checks). [MIT license](../LICENSE).
