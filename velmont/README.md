# VELMONT

A premium, quiet-luxury menswear e-commerce platform built with Next.js 15,
TypeScript, Tailwind CSS, and Supabase.

## Stack

- **Framework:** Next.js 15 (App Router, React Server Components)
- **Language:** TypeScript (strict mode)
- **Styling:** Tailwind CSS, custom design tokens (ivory / beige / brown palette)
- **Fonts:** Cormorant Garamond (display) + Inter (sans)
- **Animation:** Framer Motion
- **Database / Auth / Storage:** Supabase (Postgres + Row Level Security)
- **State:** Zustand (cart, wishlist, recently viewed)
- **Forms & Validation:** React Hook Form + Zod
- **Charts:** Recharts (admin analytics)
- **Deployment:** Vercel-ready; Cloudflare-compatible (standard Next.js output)

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run the migrations in order:
   - `supabase/migrations/0001_init.sql` — schema, RLS policies, triggers
   - `supabase/migrations/0002_seed.sql` — demo products/collections (optional)
   - `supabase/migrations/0003_checkout_function.sql` — atomic order creation
   - `supabase/migrations/0004_contact_submissions.sql` — contact form table
3. Promote your own account to admin so you can access `/admin`:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```

### 3. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and
`SUPABASE_SERVICE_ROLE_KEY` from your Supabase project settings.

### 4. Run the dev server

```bash
npm run dev
```

Visit `http://localhost:3000`.

## What's wired up vs. what needs a key

| Feature | Status |
|---|---|
| Product catalog, search, filtering, collections | Fully functional against Supabase |
| Cart, wishlist, recently viewed | Fully functional (client-persisted + synced for signed-in users) |
| Auth (login/register/account) | Fully functional via Supabase Auth |
| Order creation, inventory decrement | Fully functional, atomic (see `create_order` SQL function) |
| Admin dashboard (products/orders/customers/coupons/inventory/analytics) | Fully functional, RLS-protected |
| Payment collection | **Stub** — the checkout API computes the exact charge total server-side and has the Stripe PaymentIntent call commented in at the integration point. Add `STRIPE_SECRET_KEY` + mount `PaymentElement` in `src/app/checkout/page.tsx` to activate. |
| Transactional email (order confirmation, contact form) | **Stub** — Resend integration point is commented in `src/app/api/contact/route.ts`; add `RESEND_API_KEY` to activate. |
| Tax calculation | Flat $0 placeholder — swap in Stripe Tax / TaxJar / Avalara before launch. |
| Rate limiting | In-memory fallback in `middleware.ts` (fine for a single instance); swap in the Upstash-backed limiter in `src/lib/utils/rate-limit.ts` for multi-instance production by setting `UPSTASH_REDIS_REST_URL`/`TOKEN`. |

## Project Structure

```
src/
  app/                # Routes (App Router)
    admin/             # Admin dashboard (staff/admin only, enforced by middleware + RLS)
    api/               # Route handlers
    (storefront pages) # /, /shop, /product/[slug], /cart, /checkout, /account, etc.
  components/
    layout/            # Header, footer, mobile menu, search overlay
    home/               # Homepage sections
    product/            # Product card, gallery, reviews, add-to-cart
    account/, admin/, legal/, cart/, ui/
  lib/
    data/               # Server-side Supabase queries (Server Components only)
    supabase/           # Browser / server / admin Supabase clients + types
    validations/        # Zod schemas
    utils/               # Formatting, rate limiting, cn()
  store/                # Zustand client state
  middleware.ts          # Auth session refresh, route guards, rate limiting
supabase/
  migrations/            # SQL schema, RLS policies, seed data
```

## Design System

Colors, type scale, spacing, and animation timing all live in
`tailwind.config.ts`. The palette is deliberately restrained — no saturated
accent color — so hierarchy comes from type, weight, and space rather than
color, per the "quiet luxury" brief.

## Deployment

**Vercel:** connect the repo, set the environment variables from
`.env.example`, and deploy — no additional configuration needed.

**Cloudflare:** this is a standard Next.js app (no Vercel-specific APIs used
beyond `next/image` remote patterns), so it deploys via
`@cloudflare/next-on-pages` or Cloudflare's native Next.js support with the
same environment variables.

## Performance & Accessibility

- Server Components by default; client components only where interactivity
  requires it (cart, forms, modals).
- `next/image` throughout with explicit `sizes`, AVIF/WebP, and long cache TTL.
- Homepage and collection data revalidate hourly (`export const revalidate`)
  rather than fetching on every request.
- WCAG AA: visible focus rings (never suppressed), focus traps on all
  modals/drawers, `aria-label`s on icon-only buttons, semantic landmarks,
  skip-to-content link, `prefers-reduced-motion` respected globally.
