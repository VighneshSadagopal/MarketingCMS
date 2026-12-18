# DrupalAsia Marketing CMS

A small CMS where the marketing team and the owner plan, review and schedule social posts for LinkedIn, X and Instagram.

Built with Next.js 16 (App Router), shadcn/ui components, Tailwind CSS v4 and Supabase (Postgres, Auth, Storage).

## Features

- **My work (homepage, `/`)**: each person's dashboard of their assigned posts: Assigned, Open, Completed and Overdue counts, an "Up next" list (overdue first, then soonest target) with deadline labels, posts waiting for their review, a progress bar with posts per stage, and their completed posts. The owner can switch to any team member's view.
- **Kanban board** (`/board`) with six columns: Todo, Changes suggested, In progress, Ready for review, Ready for schedule, Done / Posted. Drag cards between columns. Each card shows who it is waiting on: the assignee, or the reviewer while it is in Ready for review. Clicking a person's photo above the board shows the cards they are assigned to, plus the Ready for review cards they review. Only the owner and content approvers can move cards into Ready for schedule or Done / Posted (enforced in the UI, the server action and a database trigger).
- **Deadlines**: a post should be in Ready for review at least 48 hours before its target time, and in Ready for schedule at least 12 hours before. Board cards and the content page show "Review due in …" / "Scheduling due in …" as a deadline approaches (from 72 and 24 hours out), and a red "… overdue by …" label once it's missed, or "Past target date" if the post isn't posted by its target time. Rules live in `src/lib/deadlines.ts`.
- **Content detail** with LinkedIn, X, Instagram and Mastodon / Facebook post previews using the uploaded images, shown whole at their full height (Instagram shows them as a carousel).
- **Content form**: copy per platform, hashtags, link, up to 4 images shared by all platforms, assignee, reviewer, target publish date and time. X copy is limited to 280 characters; links (http://, https://, www.) don't count (checked in the form and by a database constraint). X posts can also have an optional **X first reply** with no character limit: the same account posts it as a reply under the post, for the details that don't fit (shown as a thread in the X preview). **Mastodon / Facebook** shares one copy for both networks, limited to Mastodon's 500 characters with each link counted as 23 (checked in the form and by the `content_copy_mastodon_chars` constraint); its preview shows the post on Mastodon and on Facebook, and its links are tagged `utm_source=mastodon_facebook`.
- **Review and comments**: each post has a Review and activity feed with comments, change requests and its status history. "Suggest changes" asks for a note, saves it as a change request and moves the card to Changes suggested (dropping a card on that column opens the note box). Links in comments are clickable, and comments can carry up to 4 images (pick files or paste a screenshot; stored in `content-images` under `comments/`). Change requests can be marked resolved, and board cards show open change requests and comment counts.
- **Blogs** (`/blogs`, in the main nav): blog ideas and articles, kept apart from social posts and never part of a campaign or the social calendar. "Add a blog idea" puts a card with a working title and notes in Todo; "New blog" opens the full form (title, summary, blog text in a formatted text box (Tiptap: headings, bold, italic, underline, strikethrough, highlight, sub/superscript, inline code, lists, quotes, code blocks, alignment, links, images by URL, tables, dividers, undo/redo; stored as HTML, sanitized with `sanitize-html` when shown; older plain-text blogs open as paragraphs) with word count and reading time, SEO keywords, published link, cover and images, assignee, reviewer, target date and graphic requests). Blogs follow the same review steps, comments and deadline labels as posts. Blogs are stored in the `content` table with `kind = 'blog'`.
- **Board switch**: the board has a Posts / Blogs switch (`/board` and `/board?view=blogs`); each shows only its own cards.
- **UTM tagging**: saving a post adds UTM tags to every DrupalAsia link (drupalasia.org and its subdomains) in its copy, X first reply and link field: `utm_source` = the platform (`linkedin`, `x`, `instagram`; the shared link field uses the platform when there's only one, otherwise `social`), `utm_medium=social`, and `utm_campaign` = the campaign's **UTM campaign** when the post is in a campaign. Existing UTM values are updated, other parameters kept, other sites left alone. "Tag links now" in the form shows the result before saving. Set each campaign's UTM campaign in its form; the edit page offers the names its posts already use. Rules live in `src/lib/utm.ts`.
- **Social media calendar**: month view of planned posts (by target publish date) and post ideas. Click a date to add an idea: every idea also creates a card in the Todo column, due that day. Drag an idea or a planned post to another day (or pick a new date in the side panel) to move it; the post's target date moves, keeping the time, and a post's idea moves with it. Posted posts can't be moved, and a campaign post must stay within the campaign's dates. Changing a card's target date moves its idea. Removing an idea keeps its card on the board.
- **Daily update** (`/updates`; the owner, plus any role given it on the Permissions page): one button builds a formatted summary for a chosen day, grouped by person with coloured markers (🟢 done/approved, 🔵 review, 🟡 in progress/changes, 🔴 overdue) and full post titles linked to the CMS: today's moves (posted, approved, sent for review with reviewer, changes suggested, started), new posts and ideas, comment and change-request counts; tomorrow's tasks with assignee, deadline (IST) and reviewer, using the board's deadline rules; anything overdue; and the posts going out tomorrow with time, platforms and whether they're ready. The text is editable and has a "Copy for Slack" button. Built in `src/lib/daily-update.ts`.
- **Public calendar** (`/public/calendar`): a read-only month view anyone can open from a link, without signing in ("Copy public link" on the Calendar page). It shows only post and idea titles, target dates and times (IST), campaigns and platforms: no briefs, copy, images, people, statuses or comments, and no blogs. Data comes from the `public_calendar()` database function (cached for a minute) and the page asks search engines not to index it.
- **Campaigns**: group posts under a campaign with a goal, date range, colour and default hashtags and link. The Campaigns page shows progress for each one; a campaign's page shows its posts as a timeline, flags gaps of a week or more with nothing planned, and counts posts by status. Posts pick a campaign in the content form (its defaults fill in and the date is kept within the campaign), the board can filter by campaign, and the calendar marks a campaign's colour only on days when one of its posts or ideas is due.
- **Content guidelines** (`/guidelines`, in the main nav): the DrupalAsia Connect social content guidelines, with an interactive pre-publish checklist, a UTM link builder and a "Download as Word" button (a version written to be given to an AI assistant as context). Copy lives in `src/lib/guidelines.ts`; after changing it, run `npm run guidelines:docx` to regenerate `public/downloads/drupalasia-connect-2027-social-content-guidelines.docx`.
- **Roles**: the owner is the admin and gives everyone else a role under **Team access**, either when adding them or later from the list. **Content managers** create posts and calendar ideas. **Content approvers** have the same permissions as content managers and can also move cards into Ready for schedule and Done / Posted (the app and a database trigger allow only the owner and approvers there). **Designers** can't create posts or ideas (the New content button, board "+", campaign "Add post" and calendar idea form are hidden, and the database refuses it); they work on graphics they're asked for.
- **Graphic requests**: in the content form, a content manager (or the owner) presses **Request graphic**, picks a designer and describes the graphic. The designer is added to the post (avatar on the board card, a "Graphic requested" label, and a "Graphics requested" list on their My work page). They upload the graphic in the Images section and mark it delivered, either from the content page or with a checkbox in the form. Requests, deliveries and cancellations show in the post's activity.
- **Broadcast emails** (`/emails`; the owner, email managers, and roles given Broadcast emails on the Permissions page): emails are a third kind of content (`content.kind = 'email'`, with `email_subject`, `email_preheader` and `email_html`). Each has a title, optional brief, subject line, preview text, target send date, assignee and reviewer; the HTML can come later, so an email can start as an idea. Paste the HTML or upload an .html file; a live preview shows it at desktop or mobile width in a sandboxed frame (no scripts). Copy HTML and Download .html hand it to the email tool. Emails move through the same columns as posts on the **email board** (`/board?view=emails`) and show on the **email calendar** (`/calendar?view=emails`, drag to reschedule), with the same comments, change requests and notifications. Assignee and reviewer pickers list only people who can open emails. Emails go to Ready for schedule and Done / Sent by the owner, content approvers or email managers.
- **Email manager role**: works on emails only. By default they open My work, the board, the calendar and Broadcast emails, and see only the email board and email calendar; their header button is New email. The database keeps posts, blogs, post ideas and their comments from them (`can_see_kind()`), and keeps emails and email comments from anyone without Broadcast emails access.
- **Publishing (owner only)**: approved posts (Ready for schedule, with a target date) get a **Publishing** panel on their page, shown only to the owner. **Schedule publishing** sends Instagram, Mastodon and Facebook to **Buffer** (scheduled there for the target time, images copied into Buffer; Mastodon and Facebook both use the Mastodon / Facebook copy) and queues **LinkedIn**, which the app posts itself. Every 5 minutes the database cron job `publish-due` calls `/api/publish/run` (secret: the push webhook secret), which posts due LinkedIn posts (text escaped for LinkedIn, hashtags kept, WebP images converted with `sharp`) and asks Buffer whether its posts went out. Each platform shows Scheduled / Posted (with a link) / Failed (with the reason, Retry) / Cancelled; when all are posted the card moves to Done / Posted. X isn't connected. Tables: `publications` (owner manages, team reads), `integration_settings` (Buffer channel map, LinkedIn author), `integration_tokens` (LinkedIn token, no policies: only security definer functions read it).
- **Integrations** (`/integrations`, owner only, account menu): choose the Buffer channel for Instagram, Mastodon and Facebook; connect LinkedIn (OAuth; tokens last about 60 days, then reconnect) and choose whether it posts as your profile or, the DrupalAsia page. Page posting needs a **separate** LinkedIn app whose only product is the Community Management API (LinkedIn's rule), linked to the DrupalAsia page and approved by LinkedIn; then put that app's client ID and secret in `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`, set `LINKEDIN_PAGE_ACCESS=true`, redeploy and reconnect (page mode signs in with `r_basicprofile` instead of OpenID). Environment variables (Vercel, Secret): `BUFFER_API_KEY` (Buffer personal key with all scopes, including assets), `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`; LinkedIn app redirect URL `https://marketing-cms-beryl.vercel.app/api/linkedin/callback`, products "Sign In with LinkedIn using OpenID Connect" and "Share on LinkedIn".
- **Permissions** (`/permissions`, owner only, account menu → Permissions): a grid of pages by role where the owner chooses which pages content managers, content approvers and designers can open: Board, Blogs, Calendar, Campaigns, Content guidelines, Daily update and Broadcast emails. A closed page is hidden from that role's menu, and its links send them back to My work with a note (checked in each section's `layout.tsx` via `requirePage()`). Every page is open by default except Daily update and Broadcast emails. My work, assigned posts and the profile are always open, and the owner can open everything. Stored in the `page_access` table (owner writes, everyone reads). This controls pages, not the data underneath: database rules for posts, ideas and campaigns are unchanged.
- **Google sign-in with a team allowlist**: people sign in with "Continue with Google". Only emails the owner adds under **Team access** (account menu → Team access) can sign in; a Supabase "Before user created" hook refuses everyone else, and removing someone deletes their login (their posts stay). Names and avatars come from Google. The owner is set in `supabase/schema.sql` (`vighneshp65@gmail.com`).

## Notifications

- **Bell** (header): unread count, the latest notifications, live updates (Supabase Realtime) and a pop-up toast when one arrives. **Notifications page** (`/notifications`): the last 100, mark all read, and per-person settings for which kinds to receive.
- **What notifies whom** (database triggers in `supabase/schema.sql`; nobody is notified about their own actions):
  assigned → the new assignee; Ready for review → the reviewer; changes suggested → assignee and creator; comments → assignee, reviewer and creator (several within 30 minutes fold into one); graphic requested → the designer; graphic delivered → assignee and creator; approved for scheduling → the assignee; deadlines → a daily `pg_cron` job at 09:00 IST (review due within a day or overdue → assignee; scheduling due or overdue → reviewer), once per post per day. Old notifications are cleared after 60 days (read) or 120 days.
- **Browser push**: each person turns it on per device on the Notifications page (on iPhone, after Add to Home Screen; iOS 16.4+). New notifications are posted by the database (`pg_net`) to `/api/push`, which sends them with `web-push`.

### Setting up browser push (one time)

1. Generate keys: `npx web-push generate-vapid-keys`.
2. In **Vercel → Project → Settings → Environment Variables** add:
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (public key), `VAPID_PRIVATE_KEY` (private key), `VAPID_SUBJECT` (`mailto:` + an address you own), and `PUSH_WEBHOOK_SECRET` (any long random string, e.g. `openssl rand -hex 32`). Redeploy.
3. In the **Supabase SQL editor** run, with the same secret: `select vault.create_secret('<PUSH_WEBHOOK_SECRET>', 'push_webhook_secret');`
4. Open `/notifications`, choose **Turn on for this device**, then **Send me a test**.

Until these are set, the bell works and push is simply off.

## Claude connector (MCP)

The app has an MCP endpoint at `/api/mcp` (Streamable HTTP), so Claude or another MCP client can read and write CMS content. It acts as the team member who connects it: the same row level security, triggers, notifications and activity log apply, and everything it does shows under their name. Code: `src/lib/mcp/` and `src/app/api/mcp/route.ts`.

- **Tools**: `list_team`, `list_campaigns`, `list_content` (filter by kind, status, title, target dates), `get_content`, `create_content` and `update_content` for posts, blogs and emails. There is no delete tool. Writes follow the forms' rules: posts need a platform and copy for each, X and Mastodon limits, campaign dates, and DrupalAsia links get UTM tags on every save. Target dates and times are India time. Images and graphic requests stay in the app.
- **Sign-in**: OAuth 2.1 through the project's Supabase Auth OAuth server. `/.well-known/oauth-protected-resource` tells clients to sign in there; Supabase sends people to `/oauth/consent` in this app, where they sign in with Google (if needed) and choose Allow or Deny. Only people on Team access can use it, and removing someone stops their connector straight away. No extra environment variables are needed.

### Setting up the connector (one time)

1. **Supabase → Authentication → OAuth Server**: turn on the OAuth 2.1 server, set **Authorization Path** to `/oauth/consent`, and turn on **Dynamic client registration** (Claude registers itself; every connection still needs Allow on the consent screen). The consent screen opens at the Site URL plus that path, so keep the Site URL as above.
2. **Supabase → Project Settings → JWT Keys**: the project should sign tokens with an asymmetric key (RS256 or ES256), which Supabase recommends for the OAuth server.
3. Deploy, then in Claude's connector settings choose **Add custom connector**, enter `https://marketing-cms-beryl.vercel.app/api/mcp` and connect. Sign in with Google and choose **Allow**.

To see or revoke connected apps, use Supabase → Authentication → OAuth Apps.

## Performance

- Vercel functions run in Tokyo (`hnd1`, see `vercel.json`), next to the Supabase project.
- Team members, campaigns and comment counts are cached on the server and shared across requests (`src/lib/data.ts`, `sharedQuery`). Edits in the app call `refreshShared()` (`src/app/(app)/cache-actions.ts`) so changes show straight away; otherwise the caches refresh after 10 minutes (team, campaigns) or 2 minutes (comment counts). Changes made directly in Supabase show after that time.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` with your Supabase project URL and publishable (anon) key:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
   ```

3. Run `supabase/schema.sql` once in the Supabase SQL editor (already done for the `marketing-cms` project). It creates the tables, row level security policies, triggers and the `content-images` and `avatars` storage buckets.

4. Start the dev server:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000 and choose **Create an account**. The first account becomes the owner.

## Supabase settings for Google sign-in

1. **Google Cloud Console** → APIs & Services → Credentials → Create OAuth client ID (Web application).
   Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
2. **Supabase → Authentication → Sign In / Providers → Google**: turn it on and paste the client ID and secret.
3. **Supabase → Authentication → Hooks → Before User Created**: choose Postgres and `public.hook_before_user_created`.
4. **Supabase → Authentication → URL Configuration**: Site URL must be `https://marketing-cms-beryl.vercel.app/` (keep it this way), plus redirect URLs for `http://localhost:3000/auth/callback` and your deployed `/auth/callback`.
5. Optional: turn off the **Email** provider so nobody can create a password account.

## Project structure

```
src/
  app/
    (app)/            signed-in pages: my work (/), board, calendar, campaigns, content, guidelines, team, profile
    auth/callback/    magic link and email confirmation handler
    api/mcp/          MCP endpoint for Claude and other MCP clients
    oauth/consent/    consent screen for connectors (Supabase OAuth server)
    login/            sign in / create account
  components/
    board/            Kanban board and cards (dnd-kit)
    calendar/         month view and ideas panel
    campaigns/        campaign form, tag and actions
    content/          form, social previews, status actions
    ui/               shadcn/ui components
  lib/
    supabase/         browser, server and proxy clients
    mcp/              MCP tools and bearer-token check
    data.ts           server-side data access
    types.ts          statuses, platforms and row types
  proxy.ts            refreshes the session and guards routes
supabase/schema.sql   database schema, policies and storage
```

Add more shadcn/ui components with `npx shadcn@latest add <component>`.
