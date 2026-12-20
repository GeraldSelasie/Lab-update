# Ger Lab Workspace online

This folder is the GitHub repository to upload. It contains the public interface, fictional demo, Supabase database migration and server functions. It contains no personal workspace export.

## What runs where

- GitHub Pages serves the interface and public demo.
- Supabase Auth and Postgres handle accounts, isolated workspaces, and saved versions. The demo works without Supabase and never writes to it.
- Members register a username and six digit PIN. The server rate limits attempts and derives Auth credentials using a server secret. PINs have limited entropy and no self-service recovery. An administrator uses a Supabase email and strong password.
- The optional AI button sends only the text explicitly entered in its panel to the OpenAI API. It returns suggestions for review and does not run tasks or edit the workspace.

## Set up

1. Create a Supabase project. In its Auth settings disable public signups. The PIN function creates member accounts through the server. Create your admin email/password user in the Supabase dashboard and confirm the email there.
2. Apply the SQL in `supabase/migrations/20261221000100_workspaces.sql` using the SQL editor, or use the Supabase CLI with `supabase link --project-ref YOUR_PROJECT_REF` and `supabase db push`. Use one method.
3. In the SQL editor, promote your account, replacing the email below.

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'YOUR_ADMIN_EMAIL');
   ```

4. Install and sign in to the Supabase CLI. From this folder, link the project as above. Set a long random server secret, then deploy the functions.

   ```sh
   supabase secrets set PIN_DERIVATION_SECRET=YOUR_LONG_RANDOM_SECRET
   supabase functions deploy pin-auth --no-verify-jwt
   supabase functions deploy ai-suggest --no-verify-jwt
   ```

   The PIN secret must remain stable. Changing it prevents existing PIN users from signing in. Supabase supplies its URL and API keys to edge functions. For AI, optionally set `OPENAI_API_KEY` as a Supabase secret. You can also set `OPENAI_MODEL`. Never put either the service role key or the OpenAI key in GitHub or `config.js`.
5. Edit `public/config.js` with your Supabase project URL and public anon key. These public values can be committed. Upload this folder's contents to the root of a GitHub repository, including `.github` and `supabase`. In GitHub Settings → Pages choose GitHub Actions as the source. Run the Pages workflow or push to main.
6. Open the Pages URL, choose Admin sign in, and sign in with your admin email and password. In the workspace choose Load data and select the separate private import file. Confirm the import. The cloud status should say Saved to cloud. Open the site on another device and sign in to see the same workspace.

## Using it

The public demo uses fictional data and changes last only in the open session. Share the Pages URL with `?demo=1` appended to open it directly. Members have separate workspaces. Admin access enables AI suggestions for the admin's own workspace and does not grant access to member workspaces.

Edits save to the cloud after a short delay. Quick note drafts also save while typing. Task and other dialog changes save when submitted. Watch the status bar before closing the page. If two devices edit the same revision, the second save is stopped. Download a copy, reload the cloud version, then merge the changes manually. Saved history can restore a prior cloud revision. History stores full snapshots and consumes database space.

History shows task completion dates from log entries. Older completed tasks without a completion entry appear with an unknown date. The private import marks 14–18 December 2026 as conference days and adds one conference note. Existing scores and notes remain intact. Conference days count as expected workdays.

## Limits

GitHub Pages alone cannot run a database, authenticate users, or keep API secrets. Supabase and OpenAI usage may have costs and quotas. Six digit PINs are suitable only for low sensitivity member accounts. The admin uses a stronger password. PIN accounts have no self-service reset in this version. The app does not schedule autonomous AI actions. Enable the AI secret only if you want to use suggestions.
