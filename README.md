# my-books

A publicly deployable, self-hosted single-channel personal library application.

`my-books` is the application repository. Each deployment is an independent library (for example, `kuroneko-books` or `alice-books`): visitors can read the timeline, while only the owner authenticated through Cloudflare Access can create, edit, or delete posts.

## Stack

- Cloudflare Workers for the application runtime
- Hono for routing and HTML responses
- Cloudflare D1 for posts
- Cloudflare Access for protecting `/admin` and all write endpoints

The application stores free-form post text and UTC timestamps. The public timeline displays oldest-first, uses Japanese locale and `Asia/Tokyo`, and supports full-text substring search over post bodies. URLs in a post are rendered as safe clickable link cards; rich Open Graph metadata previews are not implemented yet.

## Requirements

- Node.js 20 or newer
- A Cloudflare account with Workers, D1, and Cloudflare Access available
- A D1 database created in your account

## Configure your own deployment

1. Clone the repository and install dependencies:

   ```sh
   git clone https://github.com/kuroneko52/my-books.git
   cd my-books
   npm install
   ```

2. Edit `wrangler.jsonc`: replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` with the database ID from your Cloudflare account. The database name can be changed to match your own instance.

3. Apply the schema to your remote D1 database:

   ```sh
   npx wrangler d1 migrations apply kuroneko-books-db --remote
   ```

   If you changed `database_name`, use that name instead.

4. Deploy the Worker:

   ```sh
   npx wrangler login
   npm run deploy
   ```

   You can use the generated `*.workers.dev` address for initial testing. Add a custom domain later if desired.

5. Configure Cloudflare Access for the deployment. Create an Access self-hosted application covering `/admin*` on the hostname, and add an allow policy for your identity. Protecting `/admin*` covers the admin page and every write endpoint (`/admin/api/...`); the public `/` timeline and `/api/posts` remain readable without login. Copy the Access application's AUD tag and your Access team domain (for example, `team-name.cloudflareaccess.com`).

6. Set the Worker secrets:

   ```sh
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
   npx wrangler secret put CF_ACCESS_AUD
   ```

   Enter the team domain and AUD tag when prompted. The Worker independently validates the Access JWT, so write operations remain protected even if a request reaches the Worker through a hostname or route not covered by the Access policy.

7. Visit `/` to read and search the timeline. Visit `/admin` after Access has been configured to post and manage entries.

## Local development

Use a local D1 database and apply migrations locally:

```sh
npx wrangler d1 migrations apply kuroneko-books-db --local
npm run dev
```

The admin routes intentionally require a valid Cloudflare Access JWT. For local UI work, use a test-only local configuration or add a development-only auth bypass; never deploy such a bypass.

## Data portability

The repository contains application code and schema, not personal posts or credentials. Posts live in each operator's D1 database. Before production use, export and restore tooling should be added so a deployment can move its records to another provider; portable JSON export/import is planned but not included in this initial scaffold.

## Current limitations

- Basic URL cards only; no external metadata fetching or image previews.
- The first version returns up to 500 posts per request; pagination is a future improvement.
- There is no in-app account system. Cloudflare Access owns the admin identity and policy.
