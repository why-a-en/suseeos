// Schema mirrors docs/DATA_MODEL.md — keep both in sync when this changes.
import {
  pgTable,
  pgEnum,
  pgPolicy,
  uuid,
  text,
  boolean,
  integer,
  numeric,
  date,
  timestamp,
  index,
  uniqueIndex,
  primaryKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { ORDER_SOURCES } from "@/lib/order-source";
import { UNSOURCED_REASONS } from "@/lib/unsourced";

// --- Enums ---------------------------------------------------------------

export const organizationStatusEnum = pgEnum("organization_status", ["active", "suspended"]);
// Per-membership, deliberately not per-user. better-auth's admin plugin
// offers users.banned, but that is global — suspending a Supplier who
// sources for two resellers would lock them out of both. Access is granted
// by the membership, so it is revoked there too.
export const memberStatusEnum = pgEnum("member_status", ["active", "suspended"]);
export const productStatusEnum = pgEnum("product_status", ["active", "archived"]);
// Where a Purchase was checked out. No longer asked for (ADR-0013: it's often
// impossible to say — a Facebook seller, a link someone forwarded), so it's
// only set on Purchases recorded before that; kept so they still say it.
export const purchasePlatformEnum = pgEnum("purchase_platform", ["lazada", "tiktok_shop", "shopee", "shein", "other"]);
// See docs/adr/0001-order-item-lifecycle-and-packing.md for why this has
// five stages, not three, and why cancelled is reachable from all of them.
// `to_buy` and `sent` were `pending` and `completed` until ADR-0010: those
// two words now belong to the Order's own (derived) status, and an item's
// lifecycle uses its own vocabulary so the two never read alike.
//
// `unsourced` (ADR-0013) sits beside `to_buy`, not after it: the Supplier
// couldn't get it, and it waits for Support to decide — back to `to_buy`, or
// `cancelled` once the customer has been told.
export const orderItemStatusEnum = pgEnum("order_item_status", [
  "to_buy",
  "unsourced",
  "purchased",
  "received",
  "packed",
  "sent",
  "cancelled",
]);

// Why a Supplier handed an item to Support as Unsourced (ADR-0013). `short`
// is set by the record step when a checkout got fewer than were ordered;
// the rest are picked by the Supplier from the buy sheet.
export const unsourcedReasonEnum = pgEnum("unsourced_reason", UNSOURCED_REASONS);

// A cancelled Order Item is a soft delete — the row stays (Order.notes,
// Customer history, and every other stage's own timestamp below all still
// reference it), it just drops out of every active view (Purchase Queue,
// Parcels, the Order's own pending count). This sentinel is what lets the
// dedicated /unsourced page find only the ones a Supplier gave up sourcing,
// not every cancellation (Support can also cancel from the Order detail
// page, for any other reason, via the same status). It's a fixed string set
// by app code, not user-entered text, so exact-matching it is reliable —
// still, always import this constant rather than retyping the literal.
export const CANT_SOURCE_REASON = "Supplier couldn't source it";

// Set by Parcels' "Cancel the rest": a Support Agent gave up waiting on the
// unfinished items of an Order so its packed items could be sent. Same
// fixed-string rule as CANT_SOURCE_REASON above.
export const CANCEL_REST_REASON = "Cancelled so the rest of the order could be sent";

// Set by the Order page's "Cancel order" on every item still in progress.
export const CANCEL_ORDER_REASON = "Order cancelled";

// RLS defense-in-depth (docs/DATA_MODEL.md §5): every tenant-scoped table
// gets this same policy. withCheck is intentionally omitted — Postgres
// falls back to using USING for INSERT/UPDATE checks too when WITH CHECK
// isn't given, so this one expression covers reads and writes.
//
// Every table using this also needs `ALTER TABLE ... FORCE ROW LEVEL
// SECURITY` added by hand to its migration — Drizzle's .enableRLS() only
// emits plain ENABLE, and Postgres exempts a table's *owner* from RLS
// unless FORCE is set too. Our app connects as the owning role, so
// without FORCE these policies would silently do nothing.
const tenantIsolationPolicy = () =>
  pgPolicy("tenant_isolation", {
    using: sql`organization_id = current_setting('app.organization_id')::uuid`,
  });

// --- Tables ----------------------------------------------------------------

// --- Auth tables -----------------------------------------------------------
//
// Owned by better-auth (docs/plans/better-auth-migration.md). Shapes are
// dictated by @better-auth/core's table definitions, but expressed in this
// file's conventions — `uuid` primary keys rather than better-auth's default
// text ids (config.ts sets `advanced.database.generateId: "uuid"` to match),
// and `withTimezone` timestamps.
//
// NONE of these are RLS-scoped, and that is not an oversight: each is read in
// order to *establish* the tenant scope, so none can be gated on it. See
// docs/DATA_MODEL.md §5 and ADR-0002.

// The tenant. One row per business using the platform.
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  // Required by better-auth's organization plugin. Nothing routes by slug
  // today — ADR-0002 keeps the Organization out of the URL — but it is kept
  // populated so subdomains stay possible without a backfill later.
  slug: text("slug").notNull(),
  logo: text("logo"),
  metadata: text("metadata"),
  // Pre-dates better-auth; carried through as an `additionalFields` entry in
  // config.ts. Suspension is the only lever over a client account.
  status: organizationStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("organizations_slug_unique").on(table.slug)]);

// The person. Deliberately NOT the membership — a Supplier sourcing for two
// resellers is one user with two `members` rows. Email is globally unique
// because it identifies a person, not a person-within-an-Organization.
//
// No password here: better-auth stores credentials on `accounts`, with
// providerId in the `local:credential` namespace.
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    // Platform-level administration — us, the operator. NOT the functional
    // role, which lives on `members.role`. Two deliberately separate axes;
    // see docs/plans/better-auth-migration.md §3 and
    // docs/adr/0007-platform-admin-role.md. `"platform_admin"` for an
    // operator, null for everyone else — better-auth's admin plugin (which
    // owns this column) stamps every OTHER new user with its own default
    // ("user") on creation, harmlessly; nothing in this app's server actions
    // ever writes `PLATFORM_ADMIN_ROLE` here, only a script run with direct,
    // elevated DB credentials, so there is still no in-app path to granting
    // yourself platform admin.
    role: text("role"),
    // Set whenever a password was chosen by someone other than its owner —
    // account creation, or an Admin resetting a forgotten one. Cleared by a
    // successful self-service change. This is what stops an Admin keeping
    // standing access to a colleague's account via the password they issued.
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    banned: boolean("banned").default(false),
    banReason: text("ban_reason"),
    banExpires: timestamp("ban_expires", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

// Credentials and linked provider accounts. `password` holds the argon2id
// hash — the same format as the old users.password_hash, moved verbatim, so
// migrating users are never asked to reset.
//
// `issuer` is required and carries a unique index with accountId. It is
// missing from output produced by older better-auth CLI versions; omitting
// it breaks credential sign-in.
export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issuer: text("issuer").notNull(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("accounts_issuer_account_id_unique").on(table.issuer, table.accountId),
    index("accounts_user_id_idx").on(table.userId),
  ],
);

// Which Organization a person belongs to, and what they do there. Role is
// text rather than a pg enum because better-auth writes comma-separated
// values for a multi-role member, which an enum cannot hold. `AppRole` in
// src/lib/auth is the real union, and what gives compile-time safety.
export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    // Suspended members keep their row — and therefore every Order and
    // Product they created stays attributable — but resolve to no session
    // for this Organization. Removal is a separate, harder action.
    status: memberStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("members_organization_user_unique").on(table.organizationId, table.userId),
    index("members_organization_id_idx").on(table.organizationId),
    index("members_user_id_idx").on(table.userId),
  ],
);

// Required by the organization plugin. Joining an Organization is by
// invitation only (ADR-0005 §6) — no RLS policy: it must be readable
// pre-auth, by an invitee who has no session yet, to accept it at all.
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("invitations_organization_id_idx").on(table.organizationId),
    index("invitations_email_idx").on(table.email),
  ],
);

// Backs the session cookie. `token` is stored as better-auth issues it —
// see docs/research/better-auth-spike.md §2 for why that is a downgrade from
// the hash-only column it replaces, and why it was accepted.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    // The active Organization — the seam that makes one person able to work
    // in several. src/lib/tenancy.ts reads this, not users.organization_id
    // (which no longer exists). ADR-0002 decision 3.
    activeOrganizationId: uuid("active_organization_id").references(() => organizations.id),
    // Set by the admin plugin while a platform admin is acting as someone
    // else. Deleted with the session, which is why impersonationEvents below
    // exists as a durable record.
    impersonatedBy: uuid("impersonated_by").references(() => users.id),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sessions_token_unique").on(table.token),
    index("sessions_user_id_idx").on(table.userId),
  ],
);

// Email verification and password-reset tokens. Unused until those flows
// ship, but the plugin expects the table.
export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

// Append-only audit of support impersonation. Not part of better-auth:
// `sessions.impersonated_by` disappears when the impersonated session ends,
// which is exactly the wrong property for a record of one company's staff
// reading another company's customer data. Nothing in the app deletes from
// this table.
export const impersonationEvents = pgTable(
  "impersonation_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: uuid("admin_user_id")
      .notNull()
      .references(() => users.id),
    targetUserId: uuid("target_user_id")
      .notNull()
      .references(() => users.id),
    organizationId: uuid("organization_id").references(() => organizations.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [index("impersonation_events_admin_idx").on(table.adminUserId, table.startedAt)],
);

// A real, searchable entity (docs/PRD.md §5.3) — not free text on the
// order. Created inline while logging an order (search-or-create).
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    // Nullable at the DB level even though the create-customer form
    // requires it (docs/PRD.md §5.3) — a handful of test customers
    // predate this field. Every customer created going forward will have
    // one; this just avoids inventing a fake backfill value for the ones
    // that don't.
    address: text("address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // A Customer used to be denormalized to the Store they first walked
    // into (ADR-0005 Phase 2: dropped — a person is one Customer per
    // tenant, matching Products, visible from every Store).
    index("customers_organization_name_idx").on(table.organizationId, table.name),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// The catalog entry — created once by a Support Agent, reused across
// order items. The `modifiers` JSONB column from the first schema draft is
// gone — modifiers are now relational, see below.
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    // Optional in the form; an empty string when not given, so readers never
    // have to branch on null for it.
    description: text("description").notNull(),
    // The base price: what every Combination sells for unless
    // productCombinations below overrides it. A Simple product (no
    // Modifiers) has only this. Source links moved to productSourceLinks.
    price: numeric("price", { precision: 12, scale: 2 }),
    status: productStatusEnum("status").notNull().default("active"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("products_organization_status_idx").on(table.organizationId, table.status),
    index("products_organization_name_idx").on(table.organizationId, table.name),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// One-to-many, separate table (rather than an array column) so images can
// be ordered and a primary image is unambiguous.
export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("product_images_product_sort_idx").on(table.productId, table.sortOrder),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// Where a Supplier can buy a Product — the highest-leverage field (see
// docs/PRD.md §9.1): with a link they skip searching entirely. A Product
// can have several, including more than one on the same shop (two sellers
// of the same item); `note` is what tells those apart ("DenimCo Official").
export const productSourceLinks = pgTable(
  "product_source_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    note: text("note"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("product_source_links_product_sort_idx").on(table.productId, table.sortOrder),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// A Combination is one pick of an Option from each of a Product's
// Modifiers (Black / XL). Rows here are EXCEPTIONS only: a Combination with
// no row sells at the Product's base price. That keeps every existing
// product correct with no backfill, and lets Options be attached later
// without first pricing every new Combination. See
// docs/adr/0012-combination-pricing.md.
//
// `optionKey` is the Combination's Option ids, sorted and comma-joined — see
// combinationKey() in src/lib/combinations.ts, the one place that builds it.
export const productCombinations = pgTable(
  "product_combinations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    optionKey: text("option_key").notNull(),
    // Null = the base price.
    price: numeric("price", { precision: 12, scale: 2 }),
    // false = this Combination doesn't exist (White only comes in M), so the
    // order wizard won't offer it.
    isSold: boolean("is_sold").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("product_combinations_product_key_unique").on(table.productId, table.optionKey),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// An organization-wide, reusable attribute type (e.g. "Color") — not typed
// fresh per product. See docs/PRD.md §5.2 / docs/CONTEXT.md.
export const modifiers = pgTable(
  "modifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("modifiers_organization_name_unique").on(table.organizationId, table.name),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// One value within a Modifier (e.g. "Black" within "Color") — the global
// list. A product picks a subset; see productModifierOptions below.
export const modifierOptions = pgTable(
  "modifier_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    modifierId: uuid("modifier_id")
      .notNull()
      .references(() => modifiers.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    uniqueIndex("modifier_options_modifier_value_unique").on(table.modifierId, table.value),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// Join table: which of a Modifier's global Options actually apply to a
// given Product. Which *Modifiers* a product uses is derivable by joining
// through this table — no separate product<->modifier table needed.
export const productModifierOptions = pgTable(
  "product_modifier_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    modifierOptionId: uuid("modifier_option_id")
      .notNull()
      .references(() => modifierOptions.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("product_modifier_options_unique").on(table.productId, table.modifierOptionId),
    index("product_modifier_options_product_idx").on(table.productId),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// A Store-wide label for grouping the catalog ("Skincare", "Korean") — a
// Product carries any number of them. Store-wide rather than free text per
// product so "skincare" and "Skincare" are one Tag the list can filter by;
// the unique index is on lower(name) for the same reason. See CONTEXT.md.
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("tags_organization_name_unique").on(table.organizationId, sql`lower(${table.name})`),
    tenantIsolationPolicy(),
  ],
).enableRLS();

export const productTags = pgTable(
  "product_tags",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.tagId] }),
    index("product_tags_tag_idx").on(table.tagId),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// A customer's request, logged by a Support Agent — a header only. No
// status of its own; see orderItems and
// docs/adr/0001-order-item-lifecycle-and-packing.md for why.
// Where the Customer's request came in — the chat app the Support Agent
// took the order on. Closed set on purpose: free text would split one
// channel across "FB", "facebook", "Facebook page" and make counting by
// source useless. "other" catches walk-ins, phone calls and anything new
// until it earns its own value (adding an enum value is a one-line
// migration).
export const orderSourceEnum = pgEnum("order_source", ORDER_SOURCES);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    // What a Support Agent actually says to a Customer — "check on order
    // K3XQ9M" — instead of the id above, which is neither said aloud nor
    // typed. 6 characters from the same misread-proof alphabet temporary
    // passwords use (services/password.ts), picked and checked for
    // collision by services/orders.ts. Deliberately random, not
    // sequential: a sequential number tells anyone who sees two of them
    // roughly how many orders this Store has ever placed, which is
    // nobody else's business.
    orderNumber: text("order_number").notNull(),
    screenshotUrl: text("screenshot_url"),
    notes: text("notes"),
    // Null only on orders saved before this was recorded, and on drafts not
    // yet given one — placing an order requires it (services/orders.ts).
    source: orderSourceEnum("source"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Null = still a draft, composed via the order wizard (customer picked,
    // zero or more items added) but not yet handed off — a draft's items
    // don't need to be pending demand the Supplier acts on yet. Set once
    // "Place order" is used; that's also the moment items start counting
    // toward the Purchase Queue in practice (they're only inserted then).
    placedAt: timestamp("placed_at", { withTimezone: true }),
  },
  (table) => [
    index("orders_organization_customer_idx").on(table.organizationId, table.customerId),
    // Enforces the one invariant a random pick needs backing up: the
    // service layer generates and retries against this, never trusts the
    // random draw alone.
    uniqueIndex("orders_organization_order_number_unique").on(table.organizationId, table.orderNumber),
    // `id` is part of the key because the Order log pages by keyset on
    // (created_at, id) — see fetchOrdersPage. created_at alone isn't unique,
    // so the sort it defines isn't total and a cursor on it drops or repeats
    // rows exactly at a page boundary. Including id here lets Postgres serve
    // the row-wise comparison and the ORDER BY from one index scan.
    index("orders_organization_created_idx").on(
      table.organizationId,
      table.createdAt,
      table.id,
    ),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// One real checkout (Lazada, TikTok Shop, Shopee, Shein…): what was paid, when, by whom,
// and the invoice photos to prove it (purchase_photos). The Order Items it
// bought point here (order_items.purchase_id), so a Purchase can span
// several Products — one checkout usually does. Photos are optional at
// creation (the invoice often arrives after the fact) and can be added
// later; the total is not. See docs/adr/0011-purchase-records.md.
export const purchases = pgTable(
  "purchases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    // The calendar day of the checkout, as the Supplier states it — not a
    // timestamp: it's often recorded the day after, and a time would claim
    // a precision nobody entered.
    purchasedOn: date("purchased_on", { mode: "string" }).notNull(),
    totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
    platform: purchasePlatformEnum("platform"),
    // The platform's own order number, for finding it again in the app.
    platformOrderRef: text("platform_order_ref"),
    purchasedById: uuid("purchased_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("purchases_org_purchased_on_idx").on(table.organizationId, table.purchasedOn, table.createdAt),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// A Purchase's invoice photos — several, since a long invoice is often
// more than one screenshot. Same shape as product_images: ordered, the
// file itself in R2 under `{org}/invoice/`.
export const purchasePhotos = pgTable(
  "purchase_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    purchaseId: uuid("purchase_id")
      .notNull()
      .references(() => purchases.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("purchase_photos_purchase_sort_idx").on(table.purchaseId, table.sortOrder),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// One line of an order — a product + a modifier-option combination (see
// orderItemModifiers) + quantity. Carries its OWN status, independently of
// every other item on the same order: the Supplier's Purchase Queue
// batches items by product across many different orders/customers at
// once, not by whole order, so status can't live on `orders`.
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull().default(1),
    // The price of one unit when the line was saved — its Combination's
    // price, else the Product's base price. A snapshot, so repricing a
    // Product later never rewrites what past orders and Insights say was
    // sold. Null only when the Product had no price at all.
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }),
    status: orderItemStatusEnum("status").notNull().default("to_buy"),
    // Set on the pending remainder when a Supplier could only buy part of
    // this line's quantity: the original row keeps the bought quantity and
    // moves to Purchased, and a new row with the rest stays Pending and
    // points back here. One row, one status still holds (ADR-0001); this is
    // only what lets the Purchase Queue and Parcels say "short" about it.
    // See docs/adr/0009-partial-purchase-and-order-level-send.md.
    splitFromId: uuid("split_from_id").references((): AnyPgColumn => orderItems.id, { onDelete: "set null" }),
    // The Purchase that bought this line; null while To buy, and on rows
    // purchased before Purchases existed.
    purchaseId: uuid("purchase_id").references(() => purchases.id),
    // Unsourced (ADR-0013): set when a Supplier hands the item to Support,
    // and kept after Support decides, so the Unsourced log's Closed tab can
    // still say what happened. Overwritten if it's handed over again.
    unsourcedReason: unsourcedReasonEnum("unsourced_reason"),
    unsourcedNote: text("unsourced_note"),
    unsourcedAt: timestamp("unsourced_at", { withTimezone: true }),
    unsourcedById: uuid("unsourced_by_id").references(() => users.id, { onDelete: "set null" }),
    // Support's answer when sending it back to the queue ("customer is OK
    // with Black instead") — shown to the Supplier on the line.
    retryNote: text("retry_note"),
    retriedAt: timestamp("retried_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    packedAt: timestamp("packed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Powers the Purchase Queue: group pending items by product, across
    // every order/customer in the tenant.
    index("order_items_org_product_status_idx").on(
      table.organizationId,
      table.productId,
      table.status,
    ),
    // Powers Parcels (the packing queue) and general order-log filtering.
    index("order_items_org_status_created_idx").on(
      table.organizationId,
      table.status,
      table.createdAt,
    ),
    index("order_items_org_order_idx").on(table.organizationId, table.orderId),
    index("order_items_purchase_idx").on(table.purchaseId),
    tenantIsolationPolicy(),
  ],
).enableRLS();

// Join table: which Modifier Option(s) were selected for this line — e.g.
// Color=Black *and* Size=M on the same item.
export const orderItemModifiers = pgTable(
  "order_item_modifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    modifierOptionId: uuid("modifier_option_id")
      .notNull()
      .references(() => modifierOptions.id),
  },
  (table) => [
    uniqueIndex("order_item_modifiers_unique").on(table.orderItemId, table.modifierOptionId),
    index("order_item_modifiers_item_idx").on(table.orderItemId),
    tenantIsolationPolicy(),
  ],
).enableRLS();
