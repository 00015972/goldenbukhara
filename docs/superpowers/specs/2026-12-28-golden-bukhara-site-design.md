# Golden Bukhara website and admin panel: design spec

- **Date:** 2026-12-28
- **Status:** approved design, ready for an implementation plan
- **Visual design:** Round 3 on the design canvas, <https://claude.ai/artifact/12baG6vzFRLVhDDKE1T48U#page-round3> (artboards "Home" and "Order")
- **Source brief:** "Golden Bukhara Website Menu and Online Ordering" (docx from the business owner)

## 1. Summary

Golden Bukhara is a new Bukharian/Uzbek food business in Wellington, New Zealand. It sells at markets and events and takes pre-orders and catering. This project builds:

1. A **public website**: story, history, menu, family meal packages, customer reviews, ordering conditions and allergen information.
2. An **online order request** flow ("Build Your Own Order"). A request is not a confirmed or paid order: the owner checks it, confirms it and sends payment instructions.
3. An **admin panel** for the owner. She can edit the menu, prices, packages, reviews, order rules and page content, and manage incoming order requests.

Everything runs on Cloudflare's free tier.

## 2. Goals and non-goals

### Goals

- The owner can run the site without a developer: change prices, mark dishes sold out, pause orders, approve reviews and edit texts and photos.
- Customers can build an order on a phone in under two minutes. They see the subtotal live and get a clear "request received, not yet confirmed" message and email.
- The owner hears about every new request immediately on Telegram, and no request is ever lost.
- The public site matches the approved Round 3 design (Saffron Feast), including the steam and kazan-fire animations, and respects reduced-motion settings.
- Clean, tested and documented code: README, tests, sensible commits.

### Non-goals (first version)

- Online payment. The owner sends payment instructions after confirming.
- Delivery fee calculation. Delivery is "by arrangement" and the fee is confirmed before payment.
- More than one admin account, and roles or permissions.
- Languages other than English.
- Stock or inventory counts, beyond an "available / sold out" switch per dish.
- A customer account or login.

## 3. Decisions made with the owner

| Topic | Decision |
| --- | --- |
| Visual design | Design D "Saffron Feast" (light, photo collage) with design E's animations: steam over food, fire and embers over the kazan. |
| Menu | The brief's 7 dishes. Shashlik, chicken samsa and the separate salad are dropped; the salad comes with the plov. |
| Descriptions | The longer earlier descriptions for plov, mantu and the vegetarian samsas; the brief's text for beef samsa and pakhlava. All editable in admin. |
| New order alert | Saved in the admin panel **and** sent to the owner by a **Telegram bot**. |
| Customer copy | The customer gets an **automatic email** with a copy of the request. |
| Admin sign-in | **Email and password**, with "forgot password" by email. |
| Hosting | **Cloudflare**: Workers, D1 and R2, all on the free tier. |
| Minimum order | **$50 for orders of separate dishes only. Any order that contains a family package is exempt.** The amount is editable. |
| Admin scope (v1) | Menu items, family packages, customer reviews, order rules, and page texts and photos. |
| Reviews | Customers can submit a review on the site. It stays **pending until the owner approves it**. The owner can also add reviews by hand. No invented reviews. |

## 4. Architecture

```text
Browser ──► Cloudflare Worker (Astro, server-rendered)
              ├─ public pages     /, /order, /review
              ├─ admin pages      /admin/**   (session cookie required)
              ├─ API endpoints    /api/**     (order requests, reviews, admin actions)
              ├─ D1  (SQLite)     content, orders, reviews, settings, admin user, sessions
              ├─ R2               photos (dishes, packages, page images)
              ├─ Telegram Bot API new-order alerts to the owner
              ├─ Email service    customer copy and password-reset emails
              └─ Turnstile        bot protection on public forms
```

- **Framework:** Astro with the `@astrojs/cloudflare` adapter. Pages are server-rendered on the Worker so they are fast and search-engine friendly. The order page and the admin forms use small client-side islands for interactivity. A short spike in the implementation plan confirms the adapter works on current Workers; if it does not, the fallback is Hono with server-rendered templates. The data model and API stay the same either way.
- **Language:** TypeScript (strict).
- **Database:** Cloudflare D1, accessed through **Drizzle ORM**, with SQL migrations committed in the repo.
- **Photos:** Cloudflare R2. The Worker serves them under `/media/<key>` with long cache headers. Uploads are resized in the browser before upload: 1600 px on the longest side, WebP/JPEG, at most about 600 KB.
- **Email:** Cloudflare Email Service for sending from `orders@goldenbukhara.nz`, if available on the account. Otherwise Resend's free tier. Both sit behind one `EmailSender` interface so the provider can be swapped, and tests use a fake sender.
- **Telegram:** a bot created by the owner with BotFather. The Worker calls `sendMessage` with the bot token (a secret) and the owner's chat ID (a setting).
- **Time zone:** every business rule uses **Pacific/Auckland**. Dates are stored in UTC.
- **Money:** whole cents as integers (`price_cents`). Never floats.

## 5. Data model (D1)

All tables have `id INTEGER PRIMARY KEY`, plus `created_at` and `updated_at` (UTC ISO strings) unless noted.

### `menu_items`

| Column | Type | Notes |
| --- | --- | --- |
| `slug` | text, unique | e.g. `oshi-sofi` |
| `name` | text | "Oshi Sofi" |
| `subtitle` | text, nullable | "Bukharian Plov" |
| `description` | text | long description for the menu |
| `short_description` | text | shorter text for order-page cards |
| `price_cents` | integer | 1500 |
| `unit_label` | text | "portion" or "each" |
| `category` | text | `main`, `samsa` or `sweet`, used to group the menu |
| `is_vegetarian` | integer (0/1) | |
| `allergens` | text, nullable | free text, e.g. "Contains wheat/gluten and egg." When empty, the public site shows "Please ask us about allergens." and the admin list flags the dish as "Allergens missing". |
| `photo_key` | text, nullable | R2 key |
| `is_available` | integer (0/1) | sold out = 0: still shown with a "Sold out" label, cannot be ordered |
| `is_visible` | integer (0/1) | hidden dishes are not shown at all |
| `sort_order` | integer | |

### `packages`

| Column | Type | Notes |
| --- | --- | --- |
| `slug`, `name` | text | "Bukharian Plov Feast" |
| `contents` | text | "1 plov with salad + 1 pakhlava per person" |
| `price_for_3_cents` | integer | 5700 |
| `price_for_5_cents` | integer | 9500 |
| `photo_key` | text, nullable | |
| `is_visible` | integer (0/1) | |
| `sort_order` | integer | |

Package rules from the brief (plov and mantu never in the same preset package; vegetarian packages use pumpkin or potato samsa; spinach & cheese is +$2 per piece) are shown as **notes text**, not enforced in code. The customer states their samsa choice in "special requests", and the owner adjusts the final price when she confirms.

### `orders`

| Column | Type | Notes |
| --- | --- | --- |
| `number` | text, unique | `GB-0001`, sequential |
| `status` | text | `new`, `confirmed`, `paid`, `completed` or `cancelled` |
| `customer_name`, `customer_phone`, `customer_email` | text | |
| `fulfilment` | text | `collection` or `delivery` |
| `delivery_address` | text, nullable | required when `fulfilment = delivery` |
| `preferred_date` | text | `YYYY-MM-DD` (NZ local) |
| `preferred_time` | text, nullable | `HH:MM` (NZ local) |
| `special_requests` | text, nullable | |
| `subtotal_cents` | integer | calculated on the server |
| `contains_package` | integer (0/1) | |
| `owner_notes` | text, nullable | private, admin only |
| `telegram_sent_at`, `customer_email_sent_at` | text, nullable | null means the alert failed or is pending |
| `ip_hash` | text | SHA-256 of IP and a secret salt, used only for rate limiting |

### `order_lines`

| Column | Type | Notes |
| --- | --- | --- |
| `order_id` | FK | |
| `kind` | text | `item` or `package` |
| `ref_id` | integer | `menu_items.id` or `packages.id` |
| `size` | integer, nullable | 3 or 5 for packages |
| `name_snapshot` | text | the name at the time of order |
| `unit_price_cents` | integer | the price at the time of order |
| `quantity` | integer | 1 to 99 |
| `line_total_cents` | integer | |

Snapshots keep old orders correct after the owner changes names or prices.

### `reviews`

| Column | Type | Notes |
| --- | --- | --- |
| `author_name` | text | first name and last initial, as given |
| `context` | text, nullable | dish or event |
| `body` | text | up to 600 characters |
| `status` | text | `pending`, `approved` or `hidden` |
| `source` | text | `website` (customer form) or `owner` (added by hand) |
| `consent_to_publish` | integer (0/1) | must be 1 for website submissions |
| `sort_order` | integer | |

### `settings` (key-value, one row per key)

| Key | Default | Notes |
| --- | --- | --- |
| `min_order_cents` | 5000 | |
| `min_order_exempt_with_package` | 1 | |
| `notice_hours` | 48 | |
| `orders_paused` | 0 | when 1, the order page shows `orders_paused_message` and the API refuses requests |
| `orders_paused_message` | "We are not taking online orders at the moment." | |
| `collection_text` | "Collection in Johnsonville; details after confirmation." | |
| `delivery_text` | "Delivery is by arrangement. Availability and any delivery charge are confirmed with you before payment." | |
| `telegram_chat_id` | none | |
| `owner_notification_email` | none | optional fallback for failed Telegram alerts |
| `order_conditions` | the six conditions from the brief | shown on Home |

### `page_blocks`

Editable content blocks, keyed by `key` (for example `story.title`, `story.body`, `story.highlight`, `history.body`, `history.gi_callout`, `menu.intro`, `menu.kitchen_note`, `ordering.body`, `allergen.body`, `hero.tagline`). Each row has `kind` (`text`, `rich_text` or `image`) and `value`: Markdown limited to paragraphs, *italic* and **bold**, or an R2 key for images. Rich text is rendered through a small Markdown renderer that allows only those tags, so admin text cannot inject scripts.

### `admin_users`, `sessions`, `password_resets`, `login_attempts`

- `admin_users`: `email` (unique), `password_hash` (PBKDF2-SHA256, 600,000 iterations, per-user 16-byte salt, stored as `pbkdf2$iter$salt$hash`).
- `sessions`: `id_hash` (SHA-256 of a random 32-byte token), `user_id`, `expires_at` (14 days, sliding), `created_at`. Only the hash is stored.
- `password_resets`: `token_hash`, `user_id`, `expires_at` (30 minutes), `used_at`.
- `login_attempts`: `email`, `ip_hash`, `at`, `ok`. Used for lockout.

## 6. Public site

The pages follow the Round 3 artboards. Content comes from D1 at request time, with a short cache (60 seconds) that is purged on admin save.

### `/`: Home

Sections in this order: nav, hero collage, dish-name marquee, Our Story, History, Menu, Family meal packages, Customer reviews, Ordering and Catering, Allergen Information, footer.

- **Menu:** grouped as main dishes (big photo and overlapping card), Samsa (photo plus variety cards) and Pakhlava. Each dish shows its price and allergens. Sold-out dishes show a "Sold out today" label.
- **Reviews:** the section and its nav link appear only when at least one review is `approved`. Up to 6 are shown, ordered by `sort_order`.
- **Ordering and Catering:** the four "how ordering works" steps and the conditions from `settings.order_conditions`.
- **Animations:**
  - Ken Burns zoom on the hero photos, steam over food photos, fire, flames and embers over the kazan;
  - the marquee, gentle bobbing photos, and scroll-reveal (only where `animation-timeline: view()` is supported).
  - All are inside `@media (prefers-reduced-motion: no-preference)`; with reduced motion everything is still and fully visible.
- **Favicon:** the Golden Bukhara logo (32, 180 and 512 px sizes and an SVG if available), plus `<meta>` tags for title, description and Open Graph image.

### `/order`: Build Your Own Order

- Dish cards with photo, price, short description and − / quantity / + buttons. Quantities start at 0 and never go below 0. Sold-out dishes are greyed out with "Sold out", and their + button is disabled.
- Package rows with "Add for 3 · $X" and "Add for 5 · $Y".
- A sticky "Your order" summary: lines with − / +, line totals, the subtotal in NZD, and the minimum-order note. On phones the summary is a bar fixed to the bottom with the subtotal and "Review order".
- The details form:
  - name, phone and email;
  - Collection / Delivery toggle (the address field appears only for delivery);
  - preferred date (the date picker's minimum is today plus the notice period) and time;
  - special requests;
  - Turnstile.
- **Request order** sends the request to `POST /api/orders`. On success the page shows the confirmation screen with the order number and summary, and says the order is not confirmed or paid yet. The cart is kept in `localStorage` until the request succeeds.
- When `orders_paused = 1`, the page shows the paused message instead of the form.

### `/review`: Leave a review

The fields are name (first name and last initial), dish or event (optional), review (up to 600 characters), a required checkbox "Golden Bukhara may publish my review with my first name", and Turnstile. After sending, the page says "Thank you. Your review will appear once we have read it." It is linked from the Reviews section and the footer.

### Accessibility and performance

- Real `<button>`, `<a>`, `<label>` and `<input>` elements, touch targets of at least 44 px, text contrast of at least 4.5:1, visible focus outlines, and `aria-live` on quantity changes and errors.
- Images have width and height set and are lazy-loaded below the fold. Fonts (Playfair Display and Manrope) are self-hosted as WOFF2 subsets with `font-display: swap`.
- Targets: Lighthouse score of 90+ for performance and accessibility on mobile.

## 7. Order request rules (server)

`POST /api/orders` accepts JSON:

```json
{ "lines": [{"kind":"item","id":3,"quantity":2}, {"kind":"package","id":1,"size":5,"quantity":1}],
  "customer": {"name":"", "phone":"", "email":""},
  "fulfilment": "collection" | "delivery",
  "address": "", "date": "YYYY-MM-DD", "time": "HH:MM",
  "specialRequests": "", "turnstileToken": "" }
```

The server checks, in this order, and returns `400` with field-level messages on failure:

1. **Turnstile:** the token must verify.
2. **Rate limit:** at most 5 requests per IP hash per hour; otherwise `429`.
3. **Orders paused:** if paused, return `409` with the paused message.
4. **Lines:** at least one line; each `id` exists, is visible and is available; package `size` is 3 or 5; each quantity is an integer from 1 to 99. Client prices are ignored, and prices are read from D1.
5. **Subtotal:** `subtotal = Σ quantity × current unit price`.
6. **Minimum:** if `subtotal < min_order_cents` and not (`min_order_exempt_with_package` and the order contains a package), reject with: "Orders of separate dishes need to be at least $50. Add more, or choose a family package."
7. **Customer fields:**
   - name: 1 to 80 characters;
   - phone: NZ or international digits, spaces and `+`, 7 to 20 characters;
   - email: valid format, up to 254 characters.
8. **Fulfilment:** `delivery` requires an address of 5 to 200 characters.
9. **Notice:** the requested date and time (or 12:00 if no time is given), in Pacific/Auckland, must be at least `notice_hours` from now. Otherwise reject: "Please order at least 48 hours ahead."
10. **Special requests:** up to 1,000 characters.

**On success:**

1. Insert the order and its lines in one D1 batch, with the next `GB-####` number and status `new`.
2. Respond `201 {"number":"GB-0042"}`.
3. Without delaying the response (`ctx.waitUntil`):
   - send the Telegram alert and set `telegram_sent_at`;
   - send the customer email and set `customer_email_sent_at`.
   - If Telegram fails, retry once. If it still fails and `owner_notification_email` is set, email the owner instead. The admin order list shows an "alert not sent" badge with a **Resend alert** button.

**Telegram message (plain text):**

```text
New order request GB-0042
Collection · Sat 10 Jan 2027 at 12:30

2 × Beef Samsa ($7) = $14
1 × Bukharian Plov Feast, for 5 ($95) = $95
Subtotal: $109

Name: …   Phone: …   Email: …
Address: … (delivery only)
Requests: …

Open: https://goldenbukhara.nz/admin/orders/GB-0042
```

**Customer email:**

- Subject: "We received your order request GB-0042". Sent from Golden Bukhara, with reply-to set to the owner's address.
- Body: the summary, date, collection or delivery, and this text: "Your order is not confirmed yet. We will check availability, quantities and delivery, then contact you to confirm the final price and send payment instructions. We start preparing your food once your order is confirmed and paid."
- Plain text and simple HTML versions.

`POST /api/reviews` validates the review fields, Turnstile and a rate limit of 3 per IP per day, and stores the review as `pending`. The owner gets a short Telegram note: "New review waiting for approval".

## 8. Admin panel (`/admin`)

Server-rendered pages with small islands, and the same fonts and colours as the site in a plain, practical layout. Phone-friendly, because she will mostly use it on her phone.

- **Sign in** (`/admin/login`): email and password.
  - Five failed attempts for an email or IP within 15 minutes lock sign-in for 15 minutes.
  - "Forgot password" emails a one-time link (30 minutes).
  - Sign out ends the session.
- **Orders** (default screen):
  - a list of new orders first, filterable by status and date, searchable by number, name or phone;
  - the order page shows the lines, customer, fulfilment and requests, with status buttons (new → confirmed → paid → completed, and cancel), private notes, alert status with **Resend alert**, and "Call" / "Email" links.
  - Changing the status sends nothing to the customer in v1; she contacts them herself.
- **Menu:** list with drag (or up/down) ordering and a sold-out switch. The edit form covers every column in `menu_items`, including the photo upload and allergens.
- **Packages:** list and edit form (name, contents, For 3 and For 5 prices, photo, visible).
- **Reviews:** tabs for Pending, Approved and Hidden; actions to approve, hide, edit text (for typos only) and delete; plus "Add review" for reviews collected elsewhere, which needs a confirmation that the customer agreed to publication.
- **Order rules:** minimum amount, package exemption, notice hours, pause orders (with message), collection and delivery text, conditions list, Telegram chat ID with a **Send test message** button, and an owner fallback email.
- **Page content:** forms for each `page_blocks` key, grouped by section (Hero, Story, History, Menu intro, Ordering, Allergens), with image upload where relevant and a "View on site" link.
- **Account:** change email and password.

Every admin save validates on the server and writes an `updated_at` timestamp. Destructive actions (delete review, cancel order) ask for confirmation.

## 9. Security

- **Secrets:** `.gitignore` is the first commit. Secrets live in `wrangler secret` and in local `.dev.vars`, which is git-ignored. A `.dev.vars.example` lists the keys.
- **Secret keys:** `TELEGRAM_BOT_TOKEN`, `EMAIL_API_KEY` (if Resend is used), `TURNSTILE_SECRET`, `IP_HASH_SALT` and `SESSION_SECRET`.
- **Sessions:** cookie `gb_session` with the attributes `HttpOnly; Secure; SameSite=Lax; Path=/`. Every `/admin/**` page and admin API call checks the session on the server.
- **CSRF:** admin forms and API calls require a per-session CSRF token, and `Origin` must match the site.
- **Passwords:** PBKDF2-SHA256 through WebCrypto, with constant-time comparison. The first admin account is created by a one-time CLI script (`npm run admin:create`); there is no public sign-up.
- **Input:** all input is validated with Zod schemas shared by the API and the tests. Output is escaped by Astro, and rich text goes through the restricted Markdown renderer.
- **Uploads:** images only (JPEG, PNG and WebP; content type checked by magic bytes), at most 5 MB, stored under random keys.
- **Headers:** CSP (self, Turnstile, Google Fonts only if not self-hosted), `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`.
- **Privacy:** customer data is used only to handle the order, and IPs are stored only as salted hashes. A short privacy note sits on the order page and in the footer. Orders older than 24 months can be deleted from admin.

## 10. Initial content (seed)

- **Dishes:**
  - Oshi Sofi (Bukharian Plov), $15 per portion, served with salad, contains sesame.
  - Beef Mantu, $3 each, contains wheat/gluten and egg.
  - Beef Samsa, $7 each, allergens to confirm.
  - Pumpkin Samsa, $5 each, vegetarian, contains wheat/gluten.
  - Potato Samsa, $5 each, vegetarian, contains wheat/gluten.
  - Spinach & Cheese Samsa, $7 each, vegetarian, contains wheat/gluten and milk.
  - Pakhlava (Bukharian Baklava), $4 each, contains walnuts; full allergens to confirm.
- **Packages (For 3 / For 5):**
  - Bukharian Plov Feast: $57 / $95
  - Mantu Feast: $48 / $80
  - Beef Samsa & Sweets: $54 / $90
  - Vegetarian Samsa & Sweets: $42 / $70
  - Mixed Samsa & Sweets: $48 / $80
- **Texts:** the owner's Our Story and History texts as written (italics kept), the menu intro and kitchen note, ordering text, allergen text, and the six conditions from the brief.
- **Photos:** the owner's dish, kazan and deg photos. No pakhlava photo yet, so the pakhlava card shows a neutral placeholder until she uploads one.
- **Reviews:** none. The section stays hidden until the first review is approved.

## 11. Testing

- **Unit tests (Vitest):**
  - price and subtotal calculation;
  - the minimum-order rule (dishes only, package exemption, exactly $50);
  - the notice-hours rule across NZ daylight-saving changes;
  - order number sequencing;
  - Zod validation of every field;
  - PBKDF2 hash and verify;
  - the restricted Markdown renderer (blocks scripts and links);
  - Telegram and email message formatting.
- **Integration tests** (`@cloudflare/vitest-pool-workers` with a local D1):
  - `POST /api/orders` success and each rejection;
  - Turnstile and rate limit;
  - paused orders;
  - prices recalculated after an admin price change;
  - alert failure recorded and resent;
  - review submission and approval;
  - admin auth: login, lockout, session expiry, CSRF rejection, password reset.
  - Telegram, email and Turnstile use fakes in tests.
- **End-to-end test (Playwright):** add dishes and a package, fill in the details, request the order, see the confirmation; then sign in to admin, find the order, mark it confirmed.
- **CI:** GitHub Actions runs typecheck, lint, unit and integration tests on every push. A deploy runs only from `main`, through Wrangler, after the tests pass.

## 12. Deployment

- One Cloudflare account. The Worker is `goldenbukhara`, the D1 database `goldenbukhara-db`, and the R2 bucket `goldenbukhara-media`. Turnstile has a site key for the domain.
- Domain: `goldenbukhara.nz` on Cloudflare DNS, with the Worker on the apex and `www` redirecting to it.
- Migrations: `wrangler d1 migrations apply` is part of the deploy.
- Environments: `dev` (local, `wrangler dev`) and `production`. A staging preview on `*.workers.dev` is optional.
- The README covers local setup, creating the first admin, setting up Telegram (BotFather, finding the chat ID, test message), email sender setup, and deploying.

## 13. Open items (confirm before launch)

1. Is `goldenbukhara.nz` registered, and with which registrar? It needs to move to Cloudflare DNS, or at least point to it.
2. The owner creates the Telegram bot with BotFather and messages it once so we can read her chat ID.
3. Choose the sending address (for example `orders@goldenbukhara.nz`) and the email provider (Cloudflare Email Service or Resend), then verify the domain for sending (SPF and DKIM).
4. Confirm the brief's "proposed" conditions before they go live: $50 minimum, 48 hours notice, Johnsonville collection, delivery by arrangement, payment after confirmation, custom quote for catering.
5. Confirm the allergens for Beef Samsa and Pakhlava.
6. Choose one spelling for the dish across the site: "Oshi Sofi" (brief, menu) or "Osh-i Sofi" (History text).
7. The owner's Our Story text still mentions shashlik, which is no longer on the menu. She may want to edit it.
8. Confirm the rights to use the two antique deg photos.
9. Mantu sauce: the brief says "to be confirmed".

## 14. Out of scope, possible later

Online payment (Stripe or Windcave), delivery zones and fees, customer status emails when the order is confirmed or paid, a calendar of market and event locations, Google reviews import, more admin users, and Uzbek/Russian translations.
