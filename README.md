# Golden Bukhara

Website for Golden Bukhara, a Bukharian food business in Wellington, New Zealand. It has a public site (Home, Build your own order, Leave a review, Privacy) and an admin panel that only the owner can use, for orders, the menu, prices, family packages, reviews, order rules and page content.

![Home page](docs/screenshot-home.png)

- Design spec: [docs/superpowers/specs/2026-12-28-golden-bukhara-site-design.md](docs/superpowers/specs/2026-12-28-golden-bukhara-site-design.md)
- Implementation plan: [docs/superpowers/plans/2026-12-28-golden-bukhara-site.md](docs/superpowers/plans/2026-12-28-golden-bukhara-site.md)

## How it works

Everything runs as one Cloudflare Worker. Astro renders every page on the server. The order page and the review form are small Preact islands. The admin screens are plain HTML forms. Business rules live in TypeScript modules under `src/lib` (pure functions) and `src/server` (code that uses D1, R2, Telegram and email). The Astro route files only parse the request and call those modules. Data is in D1 (SQLite) through Drizzle, and photos are in R2. Every date rule uses Pacific/Auckland time, and money is stored as whole cents.

```text
Browser ──► Cloudflare Worker (Astro, server-rendered)
              ├─ public pages     /, /order, /review, /privacy
              ├─ admin pages      /admin/**   (session cookie required)
              ├─ API endpoints    /api/**     (order requests, reviews)
              ├─ D1  (SQLite)     content, orders, reviews, settings, admin user, sessions
              ├─ R2               photos (dishes, packages, page images), served at /media/<key>
              ├─ Telegram Bot API new-order alerts to the owner
              ├─ Email service    customer copy and password-reset emails
              └─ Turnstile        bot protection on public forms
```

The project uses the Cloudflare CLI `cf` (a dev dependency, run as `npx cf`) and `cloudflare.config.ts`. There is no Wrangler config file, and none should be added.

## Local setup

You need Node.js 24.

```sh
npm ci
cp .dev.vars.example .dev.vars   # fill in local values; never commit this file
npm run db:migrate:local         # create the local D1 tables
npm run db:seed:local            # add the menu, packages, settings and page texts (safe to rerun)
npm run dev                      # http://localhost:4321 (stop it with: npx astro dev stop)
```

For `.dev.vars`, use Turnstile's always-pass test secret `1x0000000000000000000000000000000AA`, and any long random strings for `IP_HASH_SALT` and `SESSION_SECRET` (`openssl rand -base64 32`). Locally, emails are not sent. They are printed in the dev server log (`npx astro dev logs`).

Local data (D1 and R2) lives in `.cloudflare/state` and is git-ignored.

To create a local admin account:

```sh
npm run -s admin:create -- --email you@example.com --password 'a long password' > .cloudflare/admin.sql
npx cf d1 raw 00000000-0000-4000-8000-00000000db01 --local --sql="$(cat .cloudflare/admin.sql)" && rm .cloudflare/admin.sql
```

Then sign in at <http://localhost:4321/admin>.

## Tests

```sh
npm run typecheck   # generates Worker types, then astro check and tsc
npm run lint
npm test            # Vitest inside the Workers runtime with a local D1, plus Preact component tests
npm run test:e2e    # Playwright: a customer orders, then the owner confirms the order in admin
npm run preview     # production build served locally (staging mode, local database)
```

Before the first e2e run, install the browser with `npx playwright install chromium`. The e2e run builds the site in `e2e` mode, prepares the local database (migrations, seed data, an `e2e-admin@example.com` account) and serves the site on port 4321, so stop `npm run dev` first. It writes `.dev.vars.e2e` with test-only values: Turnstile's always-pass keys, the fake email sender, and no Telegram chat ID, so no message leaves your machine.

## Photos

Put the photos in `media-src/` (git-ignored) and name each file after what it is:

| File name | Used for |
| --- | --- |
| `<dish or package slug>.jpg`, for example `oshi-sofi.jpg` or `mantu-feast.jpg` | that dish's or package's photo |
| `kazan.jpg` (or `kazan-copper.jpg`) | the kazan photos in the hero and History sections |
| `deg-side.jpg`, `deg-top.jpg` | the two deg photos in History |
| `logo.png` | the logo in the header and footer, and the picture shown when a page is shared |
| `<page block key>.jpg`, for example `hero.photo_plov.jpg` | any other photo block (see Admin › Page content) |

JPG, PNG or WebP up to 5 MB each. Then upload them and point the site at them:

```sh
npm run -s media:upload -- --local > .cloudflare/media.sql      # local; leave out --local for production
npx cf d1 raw <DATABASE_ID> [--local] --sql="$(cat .cloudflare/media.sql)"
```

Each upload gets a new key that includes a hash of the file, so a replaced photo shows straight away. Photos can also be changed one at a time in the admin panel, and those are resized in the browser before upload.

To upload one file without touching the others, put it in its own folder and add `--dir <folder>`: the script uploads everything in the folder, and its SQL replaces photos changed in the admin panel.

The full-size logo is `design/logo-original.png`. The browser-tab and home-screen icons made from it are `favicon-32.png`, `favicon-512.png` and `apple-touch-icon.png` in `public/`; they change only with a deploy, not from the admin panel.

## Telegram alerts

1. The owner opens Telegram, talks to **@BotFather**, sends `/newbot` and follows the steps. BotFather replies with the bot token.
2. She opens a chat with her new bot and sends it "hi".
3. In her own browser, open `https://api.telegram.org/bot<token>/getUpdates`. In the reply, the number at `"chat":{"id": ...}` is her chat ID. The URL contains the token, so do not share it or paste it anywhere else.
4. Store the token as the `TELEGRAM_BOT_TOKEN` secret (see Deploy).
5. In **Admin › Order rules**, enter the chat ID, save, and press **Send test message**. The page shows "Test message sent." or Telegram's error.

If Telegram fails twice for an order, the alert goes to the backup email in Order rules (if one is set). The order list then shows "Alert not sent", with a **Resend alert** button on the order.

## Email

Customers get a copy of their order request by email, and the owner gets password-reset links by email. Choose one provider and verify `goldenbukhara.nz` for sending. Either way, the provider shows DNS records (SPF and DKIM) to add in Cloudflare DNS.

- **Resend:** create an account, add the domain `goldenbukhara.nz`, add the DNS records it shows, and create an API key. Deploy with `EMAIL_PROVIDER=resend`, and store the key as the `EMAIL_API_KEY` secret.
- **Cloudflare Email Service:** in the Cloudflare dashboard, set up sending for `goldenbukhara.nz` (it adds the DNS records). Deploy with `EMAIL_PROVIDER=cloudflare`; the config then adds the `SEND_EMAIL` binding. Set the `EMAIL_API_KEY` secret to `unused`.

The sending address is `EMAIL_FROM` (default `orders@goldenbukhara.nz`).

## Turnstile

In the Cloudflare dashboard, open **Turnstile**, add a widget for the hostnames `goldenbukhara.nz` and `www.goldenbukhara.nz`, and choose the Managed mode. The **site key** is public: pass it as `TURNSTILE_SITE_KEY` when you deploy. The **secret key** goes in the `TURNSTILE_SECRET` secret. `npm run deploy` refuses to deploy with Turnstile's test key.

## Deploy

Sign in once with `npx cf auth login`.

1. **Secrets.** Create a file named `.secrets.production` (git-ignored by the `.secrets*` rule) with the five secrets:

   ```sh
   TURNSTILE_SECRET=...
   TELEGRAM_BOT_TOKEN=...
   EMAIL_API_KEY=...          # or "unused" with Cloudflare Email Service
   IP_HASH_SALT=...           # openssl rand -base64 32
   SESSION_SECRET=...         # openssl rand -base64 32
   ```

2. **First deploy.** `cf deploy` creates the D1 database `goldenbukhara-db` and the R2 bucket `goldenbukhara-media` if they do not exist yet:

   ```sh
   TURNSTILE_SITE_KEY=<site key> EMAIL_PROVIDER=resend npm run deploy -- --secrets-file .secrets.production
   ```

   Optional: `SITE_URL` (default `https://goldenbukhara.nz`) and `EMAIL_FROM` (default `orders@goldenbukhara.nz`). Delete `.secrets.production` afterwards, or keep it somewhere safe outside the project. To change one secret later, run `npx cf workers secrets update <NAME>`.

3. **Database.** Find the database ID with `npx cf d1 list`, then:

   ```sh
   npx cf d1 migrations apply <DATABASE_ID>
   node scripts/seed.ts > .cloudflare/seed.sql
   npx cf d1 raw <DATABASE_ID> --sql="$(cat .cloudflare/seed.sql)"
   ```

4. **Owner account.** Type a space before this command, so the shell does not save the password in its history:

   ```sh
    npm run -s admin:create -- --email <owner email> --password '<a long password>' > .cloudflare/admin.sql
   npx cf d1 raw <DATABASE_ID> --sql="$(cat .cloudflare/admin.sql)" && rm .cloudflare/admin.sql
   ```

   The password needs at least 12 characters. Running the command again for the same email sets a new password.

5. **Photos.** Run `npm run -s media:upload > .cloudflare/media.sql`, then `npx cf d1 raw <DATABASE_ID> --sql="$(cat .cloudflare/media.sql)"` (see Photos).

6. **Domain.** The domain must be in the same Cloudflare account. `cf deploy` connects `goldenbukhara.nz` itself (`domains` in `cloudflare.config.ts`) and turns the `*.workers.dev` address off. For `www`, add a proxied DNS record for `www` and a Redirect Rule (the "Redirect from WWW to root" template) that sends `www.goldenbukhara.nz/*` to `https://goldenbukhara.nz/${1}` with status 301. Then turn on **SSL/TLS › Edge Certificates › Always Use HTTPS**: admin sign-in is refused over plain `http`.

   The 60-second page cache (Home and the order page) works only on the custom domain, not on `*.workers.dev`. An admin save clears it in the Cloudflare location that served the save, so the change shows at once there (browsers never keep their own copy). Visitors served by other Cloudflare locations see it within a minute. A deploy starts a fresh cache.

7. Open `/admin`, sign in, set the Telegram chat ID in **Order rules**, and press **Send test message**.

Later deploys are `TURNSTILE_SITE_KEY=... EMAIL_PROVIDER=... npm run deploy`. Apply new migrations first with `npx cf d1 migrations apply <DATABASE_ID>`.

### Deploy from GitHub

`.github/workflows/ci.yml` runs the checks and the e2e test on every push. On `main`, once both pass, it applies migrations and deploys. In the repository settings, add:

- **secrets:** `CLOUDFLARE_API_TOKEN` (a token with Workers Scripts, D1 and R2 edit permissions for the account) and `CLOUDFLARE_ACCOUNT_ID`;
- **variables:** `TURNSTILE_SITE_KEY`, `EMAIL_PROVIDER`, `D1_DATABASE_ID`, and optionally `EMAIL_FROM` and `SITE_URL`.

The Worker's secrets stay on Cloudflare between deploys, so GitHub never needs them.

## Before launch (spec §13)

1. Is `goldenbukhara.nz` registered, and with which registrar? It needs to move to Cloudflare DNS, or at least point to it.
2. The owner creates the Telegram bot with BotFather and messages it once, so we can read her chat ID.
3. Choose the sending address (for example `orders@goldenbukhara.nz`) and the email provider (Cloudflare Email Service or Resend), then verify the domain for sending (SPF and DKIM).
4. Confirm the brief's "proposed" conditions before they go live: $50 minimum, 48 hours notice, Johnsonville collection, delivery by arrangement, payment after confirmation, and a custom quote for catering.
5. Confirm the allergens for Beef Samsa and Pakhlava. Beef Samsa has none listed, so the site says "Please ask us about allergens." and the admin menu flags it.
6. Choose one spelling for the dish across the site: "Oshi Sofi" (brief, menu) or "Osh-i Sofi" (History text).
7. The owner's Our Story text still mentions shashlik, which is no longer on the menu. She may want to edit it in **Admin › Page content**.
8. Confirm the rights to use the two antique deg photos.
9. Mantu sauce: the brief says "to be confirmed".
10. Read the Privacy page (`/privacy`). It says orders older than 24 months are deleted, which means using **Admin › Orders › Delete old orders** now and then.
11. Add the dish photos and `logo.png` to `media-src/` and upload them (see Photos).
