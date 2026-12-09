# TASKFLOW – Backend & Database (SQLite)

This patch adds persistent storage for Spaces and Work Items, replacing the in-memory-only state previously used by `App.jsx`.

## 1. Requirements

- Node.js 20 or newer (recommended: Node.js 22 LTS)
- npm

## 2. Install and start the Backend

Open a terminal in the project root:

```powershell
cd backend
npm install
npm run dev
```

The API starts at `http://localhost:4000`.
Check it at `http://localhost:4000/api/health` – expected response:

```json
{"status":"ok","database":"connected"}
```

The database file is created automatically at:

```text
backend/data/taskflow.sqlite
```

Do not delete this file unless you intentionally want to reset local data. Back it up by stopping the backend and copying the file.

## 3. Start the React Frontend

Open a second terminal at the project root (not inside `backend`):

```powershell
npm run dev
```

Frontend API base URL defaults to `http://localhost:4000/api`. To override it, create a `.env` file in the project root:

```env
VITE_API_BASE_URL=http://localhost:4000/api
```

Restart Vite after changing `.env`.

## 4. APIs currently connected to the Frontend

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/spaces` | Load all Spaces |
| POST | `/api/spaces` | Create Space |
| PATCH | `/api/spaces/:spaceId` | Update Space |
| DELETE | `/api/spaces/:spaceId` | Delete Space and its Work Items |
| POST | `/api/spaces/:spaceId/members` | Add/update Space member |
| GET | `/api/work-items` | Load Work Items across the system |
| GET | `/api/work-items?spaceId=...` | Load Work Items in one Space |
| GET | `/api/work-items/search?key=...` | Exact Key search across Spaces |
| POST | `/api/work-items` | Create Work Item and generate Key |
| PATCH | `/api/work-items/:id` | Update Work Item |
| DELETE | `/api/work-items/:id` | Delete Work Item |
| DELETE | `/api/work-items/bulk` | Bulk delete |
| POST | `/api/work-items/bulk-move` | Move Work Items to another Space |

The API also includes initial endpoints for Work Item comments and a database schema for users, teams, releases, links, attachments metadata, activity logs and status history. These supporting modules are not all connected to the UI yet.

## 5. Database structure

`backend/src/schema.sql` creates these tables:

- `users`
- `spaces`
- `space_members`
- `teams`
- `releases`
- `work_items`
- `work_item_links`
- `comments`
- `attachments`
- `activity_logs`
- `work_item_status_history`

The `data_json` columns preserve additional front-end fields while core searchable and relational fields remain normalized in columns. This supports incremental expansion without losing current UI data.

## 6. Global Create change

Global Create now saves the Work Item and closes the modal while keeping the user on the screen they were already viewing. It no longer navigates automatically to the newly created Task Detail.

## 7. Important current limitations

- The existing Login screen is still a Frontend demo. Authentication, password hashing, access tokens and role-based API authorization are not implemented yet.
- A current user named `You` is still supplied by the existing Frontend flow; the `users` table is prepared but no real user directory is connected.
- Attachment metadata is part of the schema, but binary upload/storage is a separate step and is not yet connected.
- Comments, history, work logs, teams and releases have database structures or starter APIs, but not every Task Detail interaction has been migrated from local component state to the API.
- Workflow transition validation is still performed in the Frontend. It must also be enforced in Backend before production use.
- Data created before this patch existed only in React memory and is not automatically migrated into SQLite. Create the Spaces/Work Items again or export them before replacing the running app if you need to preserve existing session-only data.

This is a local development backend, not a production-ready deployment. Before real multi-user deployment, add authentication, authorization, server-side workflow enforcement, validation, upload handling, backups and production configuration.

## 8. Connect the My Tasks list to the loaded database records

Your current `src/pages/MyTasks/MyTasks.jsx` already receives `allTasks` from `App.jsx`, but it still initializes an internal empty array:

```jsx
const [tasks] = useState([]);
```

Replace only that line with:

```jsx
const tasks = Array.isArray(allTasks) ? allTasks : [];
```

Do not change the filters or the rest of the component. This makes My Tasks use the Work Items loaded by the Backend instead of always showing an empty list.

## 9. Sign up and Google sign-in

The sign-in page offers email/password sign-in, an email **Sign up** form and **Continue with Google**.

**Google setup (once):**

1. In Google Cloud Console open *APIs & Services → OAuth consent screen* and configure it (External, add your email as a test user while the app is in testing).
2. Open *APIs & Services → Credentials → Create credentials → OAuth client ID*, type **Web application**.
3. Under **Authorized redirect URIs** add `http://localhost:4000/api/auth/google/callback` (in production: `https://<your-api-host>/api/auth/google/callback`).
4. Put the values in `backend/.env` and restart the backend:

```
GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxxxxxxx
# Optional: GOOGLE_REDIRECT_URI (must match step 3), APP_URL (default: first FRONTEND_ORIGIN or http://localhost:5173)
```

The start-up log shows `Google sign-in: on (...)` when it is configured.

**How it works:** the button sends the browser to `GET /api/auth/google/start`, which redirects to Google (authorization-code flow with PKCE, `state` bound to the browser by an HttpOnly cookie, and a `nonce`). Google returns to `/api/auth/google/callback`; the server exchanges the code, checks the ID token (issuer, audience, expiry, nonce, verified email) and then:

- signs in the user already linked to that Google account, or
- links the Google account to the existing user with the same email (password sign-in keeps working), or
- creates a new user (role **user**, name, email and photo from Google, no password).

It then sets the usual HttpOnly session cookie and redirects to the app (`APP_URL/?auth=google`), which loads the user and opens the home screen. Set `ALLOW_SIGNUP=false` to stop new accounts (email sign-up and unknown Google emails); existing users can still sign in with Google.

Database: `users.google_sub` (unique) stores the linked Google account; `oauth_states` holds short-lived sign-in attempts.

## 10. Language (English / Vietnamese) and Multilingual

The interface supports **English** and **Vietnamese** only (English is the default).

**Switching language:** avatar menu → **Language** (right below Theme) → `EN` / `VI`. The change applies at once, is stored in the browser (`localStorage` key `taskflow.language`) and on the account (`users.language`), so the same language comes back after a reload, after signing in again and on another device.

**AI Project Assistant answers in the language of the question.** The reply language is the language of the user's message, detected by `detectLanguage()` in `backend/src/ai/language.js` (Vietnamese letters and tone marks, common Vietnamese words typed without accents, common English words; work item keys, numbers, URLs, quoted text, capitalised names and terms both languages use such as Priority, Due Date, Highest, Bug, Sprint are ignored; for "Create a task: …" the part before the colon decides). So with the interface in English a Vietnamese question gets a Vietnamese answer, and with the interface in Vietnamese an English question gets an English answer; system terms mixed into a question (button and field names, error codes, keys, titles) are kept as they are. When the message is empty (quick actions, follow-up chips), too short or unclear (only a key, a number, a name, one plain word such as "help"), the interface language is used: the UI sends `language: 'en' | 'vi'` with every `POST /api/ai/chat` and `POST /api/ai/suggest-task`; without it the account language (`users.language`), else Vietnamese. Responses return `language` and `languageSource` (`message` | `interface`). Everything the rules engine writes is bilingual (priority reasons with the 3 pillars Impact / Nature / Time, risks, plan phases, workload, task analysis, help, task suggestions, follow-up chips). With an LLM key (Gemini / OpenAI) the system prompt in the reply language is used (`systemPrompt('en' | 'vi')` in `backend/src/ai/llm.js`); neither prompt forces the interface language, and each request carries a "Reply language: …" line saying which language to use and why. Priority values still come from the rules engine. Tests: `backend/test/detectLanguage.test.js` and `backend/test/assistantLanguage.test.js` (`npm test` in `backend`).

**Multilingual (System settings › Multilingual, admins only):** list, search (name / Vietnamese / English, status), create, edit inline or in a dialog, activate / deactivate and delete the interface strings. Changes apply immediately for everyone. An inactive string shows its *Default value*.

Database: table `translations` (`id`, `name` unique key, `default_value`, `vi`, `en`, `status` active|inactive, timestamps). The strings shipped with the UI are in `backend/src/i18n/seed.json` and are added at start-up with `INSERT OR IGNORE`, so edits made by an administrator are never overwritten.

API:

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/i18n/translations` | public | all strings `{ name, defaultValue, vi, en, status }` used by the UI |
| GET | `/api/admin/translations?name=&vi=&en=&status=all\|active\|inactive&page=1&pageSize=10\|20\|50\|100` | admin | filtered page `{ items, total, page, pageSize, summary }` |
| POST | `/api/admin/translations` | admin | create `{ name, defaultValue, vi, en, status }` |
| PATCH | `/api/admin/translations/:id` | admin | change any of those fields |
| DELETE | `/api/admin/translations/:id` | admin | delete |
| PATCH | `/api/users/me` | signed in | `{ language: "en" \| "vi" }` saves the user's language |

Frontend: `src/i18n/index.js` — `tr(text, ...params)` returns the text in the current language. `text` is the English source text (or a translation `name`); `$0`, `$1`, … are replaced by the parameters, e.g. `tr('Exported $0/$1 files.', 3, 5)` → `Đã xuất 3/5 tệp.` Unknown text is shown as is. `useI18n()` re-renders a component when the language or the strings change (App uses it, so the whole UI follows).

## 11. Dashboards: access, recent list and favourites

Access (`dashboards.visibility`), chosen when a dashboard is created and changed later by its owner:

| Access | Value | Who can view | Who can edit (gadgets, layout) |
|---|---|---|---|
| Private | `private` | only the creator (owner) | the owner |
| Public | `public` | every signed-in user | every signed-in user |
| Share to | `shared` | the owner and the users in `dashboard_shares` (at least one) | the owner and the people shared with as **Edit** |

**Share to permissions** (`dashboard_shares.permission`): each person gets **Edit** (`edit`: view and change the gadgets and layout) or **View** (`view`: view only — no Edit button, no Add widget / Change layout, and the API answers `403 You have view-only access to this dashboard.` to any change). Settings and deletion stay with the creator / administrators whatever the permission. A View user may still star the dashboard (stars are personal). Shares created before permissions existed are migrated as `edit` (what they could do before).

- **Edit** (everyone who may edit it, see above) changes only its gadgets (`layout`) and its column split (`columnLayout`, **Change layout**).
- **Setting** (name, description, permission / share list, status) and deletion: only the creator, or a system administrator for a dashboard the administrator can open. Private dashboards and dashboards not shared with the administrator stay hidden from them.
- Others never see an inactive dashboard.
- Opening a dashboard (`GET /api/dashboards/:id`) records the visit in `dashboard_visits`. `?visit=0` reads it without counting a visit.
- Stars are per user (`dashboard_favorites`).

Tables: `dashboard_shares (dashboard_id, user_id, permission 'edit' | 'view')`, `dashboards` (`column_layout`: `single` | `two` | `three` | `sidebar-left` | `sidebar-right`, default `two`; `layout_json`: `[{ widgetId, column }]`, top to bottom in each column), `dashboard_shares (dashboard_id, user_id)`, `dashboard_visits`, `dashboard_favorites`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/dashboards` | every dashboard the user may open; each has `visibility`, `sharedWith: [{ id, name, email, avatarUrl, permission }]`, `sharePermission` (the viewer's own, when shared with them), `starred`, `lastVisitedAt`, `canEdit`, `canManage` |
| POST | `/api/dashboards` | `{ name, description?, visibility, sharedWith?: [{ id, permission: 'edit' \| 'view' }], columnLayout?, layout?: [{ widgetId, column }] }` |
| GET | `/api/dashboards/:id` | opens it (records the visit) |
| PATCH | `/api/dashboards/:id` | `layout`, `columnLayout`: anyone who may edit it (not View); creator / admin only: `name`, `code`, `description`, `visibility`, `sharedWith`, `status` |
| DELETE | `/api/dashboards/:id` | creator / admin only |
| PUT | `/api/dashboards/:id/star` | `{ starred }` |

Interface:
- Sidebar: the Dashboard group starts collapsed on every page load and opens only when the user clicks it. It lists the 5 dashboards opened most recently; dashboards never opened fill any empty places, newest first. A **More dashboard** link appears when the user can open more than 5.
- **Create dashboard** (sidebar **+** or **New dashboard**): a right-side drawer with only Name, Description and Permission (Private / Public / Share to — Permission and, in Dashboard setting, Status are custom dropdowns: the field shows the current choice with its icon / colour dot and opens a floating list as wide as the field, each option with a short description and a check on the current one; keyboard: arrows, Enter, Escape; Public is preselected; Share to shows one **Share to** box: the user search on top and, right below it, **People with access** (count badge). A person picked in the search appears at the top of that list, briefly highlighted, starting with **View**; each row has an **Edit / View** menu (pill button opening a floating menu with icon, short description and a check on the current choice; keyboard: arrows, Enter, Escape) and a remove button. With nobody added the list shows a short empty hint. Dashboard setting shows the same box with the saved permissions). A user with View sees a **View only** label instead of Edit. After **Save** the new, empty dashboard opens, showing only its name and **Edit** at the top right.
- **Edit** (as in Jira, on the dashboard page itself): a banner *“You are currently editing your dashboard. Changes will be saved automatically.”* and, at the top right, star, **Add widget**, **Change layout** and **Done**.
  - Each column is a dashed drop area; an empty column shows *“Drag a gadget to this column or add a new gadget”*.
  - **Add widget** opens a panel on the right with the SQL widgets the user may add (search by name). **Add** puts the gadget at the top of the column (the first column, or the column whose “add a new gadget” link was used); gadgets can also be dragged from the panel into any column. The page leaves room for the panel.
  - Gadgets are dragged by their card within a column and between columns; a blue line shows where they will land. Each gadget's **⋮** menu has Move up / Move down / Move to the left or right column / Remove (no dragging needed).
  - **Change layout** offers five splits: one column, two columns, three columns, narrow left + wide right, wide left + narrow right. With fewer columns, the gadgets of removed columns go to the bottom of the last remaining column, so nothing is lost.
  - Every change is saved automatically (after 0.4 s; the banner shows *Saving… / All changes saved*, or *Changes could not be saved. Retry*). **Done** saves any pending change and leaves Edit; leaving the page also saves it.
  - Dashboards saved before columns existed open with two columns; their widgets are spread over the columns in turn.
- **Dashboard settings**, the same way as Spaces: in the sidebar, each dashboard the user may manage (creator / admin) has a **⋮** button. Its menu has **Dashboard setting**, which opens the drawer with Name, Description, Permission and Status, and **Delete dashboard**, which asks for confirmation; deleting the dashboard that is open goes back to View all dashboard. Other users don't see the ⋮. A rename or permission change shows up right away on the open dashboard page and in the sidebar.
- **View all dashboard**: search by name, filter by access, **New dashboard** and stars. Favourites are pinned on top in A–Z order, followed by the others in A–Z order. The row menu has **Edit** (opens the dashboard in Edit) and, for the creator / admin, **Setting**, Activate / Deactivate and Delete.

## 12. Dropdowns (custom Select)

Every dropdown in the app uses `src/components/common/Select.jsx` instead of the browser's native `<select>` (User Management role / status filters and System role, Multilingual status filter and page size, Widgets modal, Teams status, Backlog status and bulk Move to, sprint modals, Create work item, task detail, Active sprints Group, Documents Date added, Dashboards Access, project settings, pagination "10 / Page", AI assistant).

- Same props as a native select (`value`, `onChange`, `disabled`, `id`, `className`, `aria-label`, `title`, `<option>` children), so `event.target.value` handlers did not change.
- The trigger is a button with rounded corners, a chevron that turns when open and clear hover / focus / disabled states. Variants: `field` (default), `inline` (blue value inside a labelled filter box), `pill` (coloured badge, e.g. Admin purple / User blue, Active green / Inactive grey, backlog status colours) and `block` (full width in forms).
- The list is rendered in a portal with fixed positioning (z-index above modals and drawers), so tables, modals and scroll areas never clip it. It opens below, or above when there is no room, and stays inside the window. Each option has a soft hover and a check on the current one; long lists (more than 10 options) get a search box.
- Closes on a click outside or Escape (Escape does not close the dialog around it). Keyboard: Enter / Space / ↑ ↓ open; ↑ ↓ Home End move; Enter picks; typing jumps to an option.
- Light and dark themes come from the palette variables (`npm run theme:palette`).

## 13. Empty tables

Tables show their "no data", "no match" and loading messages with `src/components/common/TableEmptyState.jsx`: a full-width row (`<td colSpan>`) whose block centres the icon, title, description and action horizontally and vertically. The block is as wide as the table's scroll box and sticks to its left edge, so it stays centred on screen when a wide table scrolls sideways (narrow windows). Used by Teams, List, My Tasks, Space Involved, Summary (recent work items), Dashboards, Filters, Timesheet, User Management, Widgets, task detail (child work items), and — as a block under the table — Multilingual and Documents. Light and dark colours come from the palette.
