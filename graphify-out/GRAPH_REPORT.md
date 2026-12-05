# Graph Report - TPAC  (2026-12-05)

## Corpus Check
- 454 files · ~363,434 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .example 1, (none) 1)

## Summary
- 2956 nodes · 10833 edges · 152 communities (103 shown, 49 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 72 edges (avg confidence: 0.85)
- Token cost: 98,012 input · 0 output

## Community Hubs (Navigation)
- Base Schema Setup Script
- Creator Studio & Actions
- Designer & Group Order Forms
- Auth, Session & Rate Limiting
- Admin Form Components
- Creator Earnings Migration
- Admin UI Primitives & Formatting
- UI Libraries, i18n & Toasts
- Cart & Checkout
- Product Admin & Import
- Supabase Client & Settings Actions
- Group Orders & Design Storage
- E2E Supabase Emulator
- Admin i18n & Product Form
- Zod Validation Schemas
- Catalog & Product Pages
- Shared Hooks & Formatting
- Designer Canvas Engine
- Admin Actions & Activity Log
- Account Auth Pages
- Design Studio & Pricing
- TPAC Club Loyalty Schema
- Order Notifications Dispatch
- Locale Config & Admin Pages
- WhatsApp Queue & Templates
- TPAC Club App Layer
- Studio Data & Design FAQ
- Couple Options & Product View
- DB Integration Tests
- Product Types & Printing Admin
- Garments & POD Templates
- Order Placement & Inventory SQL
- Email Templates
- Public Creators Showcase
- Seasonal Theming
- Header, Search & Filters
- Env & Admin Supabase Config
- Creator Profile & Design Editor
- Notifications, RLS & Portfolio SQL
- Size Finder & Charts
- Creators Schema Patch
- Footer, Contact & Nav
- Homepage Sections
- Admin Orders & Production
- Print File Rendering
- Cart Quote & Custom Designs SQL
- DB Roles & Admin Stats
- Root Locale Layout
- Customer Dashboard & Product Cards
- Type Editor & Uploads
- Print Area Geometry
- PWA Install & Push Toggle
- Dev Dependencies
- Customer Profiles & Addresses Schema
- Auth Triggers & DB Functions
- Store Layout & Content
- Product Studio Stage
- Runtime Dependencies
- Design & Community Pages
- Garment Mockup Links
- E2E Flow Scripts
- Seed & Image Render Scripts
- Reviews
- Design Assets & Shapes
- Group & Community Orders Schema
- Product Printing Schema
- TypeScript Config
- Docs: Designer & Printing
- Docs: Order Integrity & Trust
- Docs: Notification Channels
- Gift Box Artwork
- Artwork Recolor Tools
- CMS Pages & Sitemap
- Docs: Platform Overview
- Admin Creator Management
- Docs: Creators Marketplace
- Order Status & Orders API
- Local DB & RLS Testing
- NPM Scripts
- Designer Settings Actions
- Portfolio Admin Actions
- Store Reviews Schema
- Variants & Designs Schema
- Docs: Deployment & Admin Setup
- Unit Test Harness
- Checkout & Payments
- Creator Public Profile
- WhatsApp Compose
- Couple Options Schema
- Customer Addresses
- Bulk Orders & Quotations
- Products & Categories Schema
- Orders & Inventory History Schema
- Catalog Search Function
- Discounts & Collections Schema
- Updated-At Triggers
- Docs: TPAC Club
- Bulk Requests Schema
- Docs: PWA & App
- Page Fade Transitions
- Group Layout & Fonts
- Batch Product Creator
- Catalog Filters
- Cart Tables Schema
- Service Worker
- Isolated: SEO (hreflang, JSON LD, sitemap)

## God Nodes (most connected - your core abstractions)
1. `createClient()` - 232 edges
2. `isLocale()` - 221 edges
3. `next` - 210 edges
4. `createAdminClient()` - 180 edges
5. `useI18n()` - 176 edges
6. `adminT()` - 145 edges
7. `cn()` - 139 edges
8. `lucide-react` - 113 edges
9. `formatIQD()` - 113 edges
10. `str()` - 97 edges

## Surprising Connections (you probably didn't know these)
- `Offline Fallback Page` --semantically_similar_to--> `Design Tokens (amber #E3963C, pine #376352)`  [INFERRED] [semantically similar]
  public/offline.html → docs/ARCHITECTURE.md
- `public.group_orders` --references--> `auth.users`  [EXTRACTED]
  supabase/add-share-group-community.sql → tests/db/supabase-shim.sql
- `public.community_designs` --references--> `auth.users`  [EXTRACTED]
  supabase/add-share-group-community.sql → tests/db/supabase-shim.sql
- `public.club_ledger` --references--> `auth.users`  [EXTRACTED]
  supabase/add-tpac-club.sql → tests/db/supabase-shim.sql
- `public.club_coupons` --references--> `auth.users`  [EXTRACTED]
  supabase/add-tpac-club.sql → tests/db/supabase-shim.sql

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Order Integrity Enforced in Database** — docs_architecture_quote_cart, docs_architecture_place_order, docs_architecture_update_order_status, docs_architecture_guard_order_update, docs_architecture_guard_inventory_update, docs_architecture_postgres_rls [EXTRACTED 1.00]
- **Creator Earnings Pipeline** — docs_creators_creator_earning_on_item, docs_creators_creator_earning_on_status, docs_creators_creator_earnings, docs_creators_commission_priority, docs_creators_monthly_goals, docs_creators_collaborations [EXTRACTED 1.00]
- **Notification Delivery Channels** — docs_integrations_notification_dispatch, docs_integrations_resend_email, docs_integrations_whatsapp_cloud_api, docs_app_phone_notifications, docs_creators_email_queue, docs_architecture_notifications [INFERRED 0.85]

## Communities (152 total, 49 thin omitted)

### Community 0 - "Base Schema Setup Script"
Cohesion: 0.03
Nodes (118): addresses_one_default, addresses_updated, addresses_user_idx, bulk_order_requests_notify, bulk_order_requests_status_idx, bulk_order_requests_updated, bulk_pricing_rules_type_idx, cart_items_design_uniq (+110 more)

### Community 1 - "Creator Studio & Actions"
Cohesion: 0.05
Nodes (71): CreatorCollabs(), dynamic, EditCreatorDesign(), NewCreatorDesign(), CreatorStudioLayout(), dynamic, metadata, CreatorLinks() (+63 more)

### Community 2 - "Designer & Group Order Forms"
Cohesion: 0.05
Nodes (48): BulkForm(), onFiles(), IconBtn(), PublishDialog(), PublishForm, emptyReference(), MAX_REFERENCE_PHOTOS, ReferencePanel() (+40 more)

### Community 3 - "Auth, Session & Rate Limiting"
Cohesion: 0.06
Nodes (57): zod, cell(), GET(), GET(), AccountLayout(), dynamic, onFav(), confirmCreatorApplicant() (+49 more)

### Community 4 - "Admin Form Components"
Cohesion: 0.12
Nodes (49): AdminAttributes(), colorRow(), BulkPricing(), row(), AdminCategories(), catFields(), colFields(), AdminClub() (+41 more)

### Community 5 - "Creator Earnings Migration"
Cohesion: 0.07
Nodes (39): creator_notifications_email_queue, creator_links_creator, order_attributions_link, public.creator_cart_add(), public.creator_collaborators, public.creator_earning_on_item(), public.creator_link_click(), public.creator_links (+31 more)

### Community 6 - "Admin UI Primitives & Formatting"
Cohesion: 0.14
Nodes (38): AdminActivity(), AdminBulkDetail(), AdminBulk(), money(), AdminCommunity(), Row, STATUS, money() (+30 more)

### Community 7 - "UI Libraries, i18n & Toasts"
Cohesion: 0.10
Nodes (33): lucide-react, react, zustand, Item, upload(), Picked, TYPES, EXT (+25 more)

### Community 8 - "Cart & Checkout"
Cohesion: 0.10
Nodes (39): metadata, answers(), Item, ReorderButton(), CartDrawer(), CartLineRow(), CartPageClient(), CartSync() (+31 more)

### Community 9 - "Product Admin & Import"
Cohesion: 0.08
Nodes (43): RFC-4180, GET(), run(), remove(), save(), saveProductPrinting(), addProductImage(), bulkProducts() (+35 more)

### Community 10 - "Supabase Client & Settings Actions"
Cohesion: 0.12
Nodes (47): GET(), updateProfile(), addTestimonial(), adjustInventory(), deleteCategory(), deleteCollection(), importTestimonials(), moderateReview() (+39 more)

### Community 11 - "Group Orders & Design Storage"
Cohesion: 0.08
Nodes (41): dimensions(), POST(), schema, dynamic, GroupManagePage(), metadata, GroupManage(), decodeImage() (+33 more)

### Community 12 - "E2E Supabase Emulator"
Cohesion: 0.10
Nodes (44): andGroup(), ANON_KEY, auth(), authErr(), b64u(), checkPw(), collectFilters(), condition() (+36 more)

### Community 13 - "Admin i18n & Product Form"
Cohesion: 0.12
Nodes (28): react-dom, ProductTypes(), BatchProducts(), EditProduct(), NewProduct(), DuplicateButton(), ImagePicker(), GarmentLinksDraft() (+20 more)

### Community 14 - "Zod Validation Schemas"
Cohesion: 0.05
Nodes (41): addressSchema, bannerSchema, BULK_PRODUCT_TYPES, bulkRequestSchema, cartLineSchema, cartLinesSchema, categorySchema, CheckoutInput (+33 more)

### Community 15 - "Catalog & Product Pages"
Cohesion: 0.10
Nodes (33): GET(), CollectionPage(), generateMetadata(), Props, CouplesPage(), generateMetadata(), GroupPage(), TYPE_BY_CATEGORY (+25 more)

### Community 16 - "Shared Hooks & Formatting"
Cohesion: 0.11
Nodes (28): generateMetadata(), ProjectPage(), AccountNav(), StatusTimeline(), PhotosField(), ACCEPT, PodImages(), Slot() (+20 more)

### Community 17 - "Designer Canvas Engine"
Cohesion: 0.08
Nodes (36): compact(), composeBackdrop(), Designer(), alignTo(), applyCamera(), bbox(), capture(), copyToOther() (+28 more)

### Community 18 - "Admin Actions & Activity Log"
Cohesion: 0.15
Nodes (37): deleteColor(), deleteSize(), adjustClubPoints(), int(), saveClubSettings(), ActionState, logActivity(), str() (+29 more)

### Community 19 - "Account Auth Pages"
Cohesion: 0.10
Nodes (30): metadata, ProfilePage(), generateMetadata(), Page(), generateMetadata(), Page(), generateMetadata(), Page() (+22 more)

### Community 20 - "Design Studio & Pricing"
Cohesion: 0.08
Nodes (30): confirmSave(), downscale(), CreativeSpace(), FIT, groupTitle, Mini(), PieceCard(), Qty() (+22 more)

### Community 21 - "TPAC Club Loyalty Schema"
Cohesion: 0.11
Nodes (30): creator_earning_on_status, club_coupons_one_free_delivery, club_coupons_user, club_ledger_no_edit, club_ledger_one_earn, club_ledger_one_welcome, club_ledger_user, club_on_order_status (+22 more)

### Community 22 - "Order Notifications Dispatch"
Cohesion: 0.10
Nodes (32): dynamic, GET(), BulkResult, submitBulkRequest(), pushPublicKey(), ALWAYS, CreatorRow, processCreatorEmails() (+24 more)

### Community 23 - "Locale Config & Admin Pages"
Cohesion: 0.09
Nodes (24): AdminMenus(), dynamic, SHORT, Invoice(), ImportProducts(), CreatorOrders(), earningNote(), generateMetadata() (+16 more)

### Community 24 - "WhatsApp Queue & Templates"
Cohesion: 0.10
Nodes (30): dynamic, Payload, POST(), submit(), submit(), applyStatusUpdate(), BACKOFF_MIN, deliver() (+22 more)

### Community 25 - "TPAC Club App Layer"
Cohesion: 0.10
Nodes (30): AccountClub(), money(), dynamic, KIND, metadata, metadata, SuccessPage(), ClubPage() (+22 more)

### Community 26 - "Studio Data & Design FAQ"
Cohesion: 0.07
Nodes (35): alexandria, almarai, amiri, anton, aref_ruqaa, bangers, bebas_neue, black_ops_one (+27 more)

### Community 27 - "Couple Options & Product View"
Cohesion: 0.11
Nodes (27): CoupleOptionsEditor(), addField(), PRESETS, GiftBoxPicker(), CoupleFields(), ProductView(), addToCart(), ZoomLightbox() (+19 more)

### Community 28 - "DB Integration Tests"
Cohesion: 0.13
Nodes (24): pg@^8.23.1, pg, order(), rpc(), setStatus(), svc, buy(), earningsOf() (+16 more)

### Community 29 - "Product Types & Printing Admin"
Cohesion: 0.09
Nodes (29): remove(), addView(), save(), areaSchema, bad(), code, deletePrintArea(), deleteProductType() (+21 more)

### Community 30 - "Garments & POD Templates"
Cohesion: 0.10
Nodes (23): LayerInfo, DesignObjectCfg, inWindow(), ARTBOARD, GARMENTS, GarmentShape, garmentSvg(), GarmentView (+15 more)

### Community 31 - "Order Placement & Inventory SQL"
Cohesion: 0.14
Nodes (19): public.place_order(), public.adjust_inventory(), public.convert_quotation_to_order(), public.place_order(), public.track_order(), public.update_order_status(), public.place_order(), admin_activity_logs_created_idx (+11 more)

### Community 32 - "Email Templates"
Cohesion: 0.11
Nodes (24): GET(), STATUSES, adminNewOrderEmail(), C, CREATOR_CTA, creatorEmail(), CreatorEmailInput, customerOrderEmail() (+16 more)

### Community 33 - "Public Creators Showcase"
Cohesion: 0.13
Nodes (22): CreatorDesignsPage(), revalidate, CreatorsPage(), money(), revalidate, metadata, revalidate, TopCreatorsPage() (+14 more)

### Community 34 - "Seasonal Theming"
Cohesion: 0.14
Nodes (24): BaghdadSkyline(), house(), BULBS, ChristmasPalm(), Ctx, FestiveBar(), FooterSnow(), Garland() (+16 more)

### Community 35 - "Header, Search & Filters"
Cohesion: 0.10
Nodes (12): nextConfig, securityHeaders, framer-motion, next, dynamic, Announcement, Header(), LocaleSwitch() (+4 more)

### Community 36 - "Env & Admin Supabase Config"
Cohesion: 0.14
Nodes (17): server-only, GET(), POST(), schema, GET(), CommunityPage(), revalidate, CheckoutResult (+9 more)

### Community 37 - "Creator Profile & Design Editor"
Cohesion: 0.12
Nodes (21): CreatorDesigns(), CreatorProfile(), CATEGORIES, EditorListing, creatorFieldError(), CreatorJoinForm(), submit(), CreatorProfileForm() (+13 more)

### Community 38 - "Notifications, RLS & Portfolio SQL"
Cohesion: 0.11
Nodes (25): notifications_dedupe_idx, notifications_provider_idx, notifications_retry_idx, portfolio_clients_order_idx, portfolio_projects_order_idx, portfolio_projects_updated, public.portfolio_clients, public.portfolio_projects (+17 more)

### Community 39 - "Size Finder & Charts"
Cohesion: 0.11
Nodes (21): generateMetadata(), PRODUCTS, SizeFinderPage(), CHARTS, FITS, PRODUCTS, SizeFinder(), L() (+13 more)

### Community 40 - "Creators Schema Patch"
Cohesion: 0.15
Nodes (24): creator_earning_on_item, creator_earnings_creator_idx, creator_earnings_order_idx, creator_notifications_idx, creator_products_creator_idx, creator_products_status_idx, creator_withdrawals_creator_idx, public.creator_earning_on_item() (+16 more)

### Community 41 - "Footer, Contact & Nav"
Cohesion: 0.14
Nodes (19): ContactPage(), generateMetadata(), ContactForm(), NewsletterForm(), Footer(), show(), NavCategory, FacebookIcon() (+11 more)

### Community 42 - "Homepage Sections"
Cohesion: 0.18
Nodes (22): DEFAULT_ORDER, empty, generateMetadata(), HeroSlide, arrowOf(), BulkSection(), CategoriesSection(), CollectionsRail() (+14 more)

### Community 43 - "Admin Orders & Production"
Cohesion: 0.23
Nodes (19): AdminDesigns(), AdminOrderDetail(), amiri, Artwork, Design, amiri, ProductionSheet(), DesignReferenceBlock() (+11 more)

### Community 44 - "Print File Rendering"
Cohesion: 0.14
Nodes (22): Area, DesignPrintDetails(), fontOf(), GiftBoxPanel(), L, placement(), previewFor(), tr() (+14 more)

### Community 45 - "Cart Quote & Custom Designs SQL"
Cohesion: 0.16
Nodes (11): custom_designs_batch_idx, public.designer_options, public.designer_tiers, public.quote_cart(), custom_designs_community_idx, public.inventory_low_stock_alert(), public.quote_cart(), custom_designs_batch_idx (+3 more)

### Community 46 - "DB Roles & Admin Stats"
Cohesion: 0.15
Nodes (12): public.quote_cart(), public.gift_box_option(), public.quote_cart(), public.club_welcome(), public.admin_dashboard_stats(), public.admin_customers(), public.quote_cart(), public.gift_box_option() (+4 more)

### Community 47 - "Root Locale Layout"
Cohesion: 0.12
Nodes (16): cairo, generateMetadata(), LocaleLayout(), readex, viewport, I18nProvider(), RegisterServiceWorker(), FormKeeper() (+8 more)

### Community 48 - "Customer Dashboard & Product Cards"
Cohesion: 0.16
Nodes (15): FavoritesPage(), metadata, metadata, OrdersPage(), AccountOverview(), metadata, OrderRow(), StatusBadge() (+7 more)

### Community 49 - "Type Editor & Uploads"
Cohesion: 0.14
Nodes (21): onFile(), toWebImage(), onFiles(), cancel(), save(), DraftArea, L(), toDraft() (+13 more)

### Community 50 - "Print Area Geometry"
Cohesion: 0.17
Nodes (21): patch(), absolute(), ANCHOR, anchorArea(), areaPx(), carry(), clamp(), clampRect() (+13 more)

### Community 51 - "PWA Install & Push Toggle"
Cohesion: 0.14
Nodes (22): detect(), dismissedRecently(), InstallAppLink(), InstallEnabled, InstallPrompt(), dismiss(), InstallSheet(), Mode (+14 more)

### Community 52 - "Dev Dependencies"
Cohesion: 0.12
Nodes (22): devDependencies, tailwindcss@^4.3.5, @tailwindcss/postcss@^4.3.5, @types/node@^22.20.5, @types/pg@^8.23.1, @types/qrcode@^1.5.5, @types/react@^19.3.0, @types/react-dom@^19.3.0 (+14 more)

### Community 53 - "Customer Profiles & Addresses Schema"
Cohesion: 0.13
Nodes (21): addresses_one_default, addresses_updated, addresses_user_idx, admin_activity_logs_created_idx, bulk_pricing_rules_type_idx, customer_profiles_phone_idx, customer_profiles_role_idx, customer_profiles_updated (+13 more)

### Community 54 - "Auth Triggers & DB Functions"
Cohesion: 0.12
Nodes (14): contact_inquiries_notify, customer_profiles_protect_role, inventory_low_stock, on_auth_user_created, public.bulk_unit_price(), public.check_rate_limit(), public.current_role_name(), public.handle_new_user() (+6 more)

### Community 55 - "Store Layout & Content"
Cohesion: 0.16
Nodes (16): AdminLayout(), dynamic, metadata, StoreLayout(), HomePage(), AdminShell(), AnnouncementBar(), WhatsAppButton() (+8 more)

### Community 56 - "Product Studio Stage"
Cohesion: 0.15
Nodes (18): Btn(), DesignDraft, Draft, fromRow(), GeneratedImage, ProductStudio, strip(), StudioUploader (+10 more)

### Community 57 - "Runtime Dependencies"
Cohesion: 0.10
Nodes (21): dependencies, clsx@^2.1.1, fabric@^7.4.0, framer-motion@^12.43.0, jsbarcode@^3.12.1, lucide-react@^1.74.0, next@^16.4.6, qrcode@^1.5.4 (+13 more)

### Community 58 - "Design & Community Pages"
Cohesion: 0.14
Nodes (15): CommunityNewPage(), DesignPage(), generateMetadata(), dynamic, GroupJoinPage(), metadata, DesignFaq(), FONT_CLASSES (+7 more)

### Community 59 - "Garment Mockup Links"
Cohesion: 0.16
Nodes (18): Choice, GarmentLink, GarmentLinks(), build(), save(), pendingKey(), MockupPreview(), pct() (+10 more)

### Community 60 - "E2E Flow Scripts"
Cohesion: 0.12
Nodes (9): { chromium, devices }, db, mails, mailServer, one(), pngFile(), require, results (+1 more)

### Community 61 - "Seed & Image Render Scripts"
Cohesion: 0.15
Nodes (13): categories, collections, colors, deliveryZones, products, sizes, arr(), lastCommit (+5 more)

### Community 62 - "Reviews"
Cohesion: 0.22
Nodes (15): generateMetadata(), Props, ReviewsPage(), Waves(), CountUp(), FadeUp(), RevealCard(), QuoteMark() (+7 more)

### Community 63 - "Design Assets & Shapes"
Cohesion: 0.16
Nodes (16): circle(), DesignerFont, DesignTemplate, ellipse(), f1(), FILTER_KEYS, FontGroup, heart() (+8 more)

### Community 64 - "Group & Community Orders Schema"
Cohesion: 0.15
Nodes (16): community_designs_status_idx, design_drafts_expires_idx, group_order_members_group_idx, public.community_designs, public.design_drafts, public.group_order_members, public.group_orders, bulk_order_requests_notify (+8 more)

### Community 65 - "Product Printing Schema"
Cohesion: 0.18
Nodes (16): product_designs_product_idx, product_designs_updated, product_types_updated, products_type_idx, public.product_designs, public.product_print_areas, public.product_type_views, public.product_types (+8 more)

### Community 66 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 67 - "Docs: Designer & Printing"
Cohesion: 0.13
Nodes (18): Get the App Install Prompt, custom_garment_types / print_locations / custom_designs, design-uploads private bucket, Designer Request Flow, product_designs table, product-images storage bucket, product_print_areas table, Product Printing Configuration (+10 more)

### Community 68 - "Docs: Order Integrity & Trust"
Cohesion: 0.16
Nodes (15): adjust_inventory(), delivery_zones table, guard_inventory_update trigger, guard_order_update trigger, inventory / inventory_transactions tables, orders / order_items tables, place_order(), quote_cart() (+7 more)

### Community 69 - "Docs: Notification Channels"
Cohesion: 0.13
Nodes (17): app_secrets table (VAPID keys), Phone (Web Push) Notifications, push_subscriptions table, Checkout Request Flow, notifications table, src/lib/supabase/admin.ts (service role client), Bag Alerts (creator_stats_daily.cart_adds), creator_notifications table (+9 more)

### Community 70 - "Gift Box Artwork"
Cohesion: 0.18
Nodes (14): BOW, Bow(), BOX_TEXT_MAX, BoxView, Defs(), GiftBoxArt(), GiftOption, IDEAS (+6 more)

### Community 71 - "Artwork Recolor Tools"
Cohesion: 0.28
Nodes (14): clearBackground(), colorsOf(), dist(), hexToRgb(), load(), mainColors(), out(), recolorAll() (+6 more)

### Community 72 - "CMS Pages & Sitemap"
Cohesion: 0.18
Nodes (12): @supabase/supabase-js@^2.119.0, @supabase/supabase-js, generateMetadata(), getPage(), InfoPage(), Props, entry(), revalidate (+4 more)

### Community 73 - "Docs: Platform Overview"
Cohesion: 0.17
Nodes (15): Architecture Overview, Bulk Request Flow, bulk_order_requests / bulk_pricing_rules / quotations, convert_quotation_to_order(), proxy.ts (locale redirect + session refresh), Supabase (Postgres, Auth, Storage), External Integrations, Instagram Feed (curated) (+7 more)

### Community 74 - "Admin Creator Management"
Cohesion: 0.29
Nodes (9): AdminCreatorDesigns(), FILTERS, AdminCreators(), STATUSES, AdminWithdrawals(), FILTERS, CreatorsTabs(), creatorQueueCounts() (+1 more)

### Community 75 - "Docs: Creators Marketplace"
Cohesion: 0.19
Nodes (12): product_types table, products table, Creator Collaborations (creator_collaborators), creator_earning_on_item trigger, creator_earnings table, creator_products table, creator_withdrawals table, creators table (+4 more)

### Community 76 - "Order Status & Orders API"
Cohesion: 0.26
Nodes (10): csv(), GET(), OrderFilters, queryOrders(), canTransition(), isOrderStatus(), nextStatuses(), ORDER_FLOW (+2 more)

### Community 77 - "Local DB & RLS Testing"
Cohesion: 0.18
Nodes (10): catalog_search(), supabase/migrations, Postgres Row Level Security, test:db Postgres Integration Tests, PGHOST, PGPORT, PGUSER, local-db.sh script (+2 more)

### Community 78 - "NPM Scripts"
Cohesion: 0.15
Nodes (13): scripts, build, db:local, dev, images:render, seed:generate, start, test (+5 more)

### Community 79 - "Designer Settings Actions"
Cohesion: 0.27
Nodes (10): bad(), deleteDesignerOption(), deleteDesignerTier(), GROUPS, int(), refresh(), saveDesignerOption(), saveDesignerSettings() (+2 more)

### Community 80 - "Portfolio Admin Actions"
Cohesion: 0.22
Nodes (11): CATEGORIES, clientSchema, deletePortfolioClient(), deletePortfolioProject(), imageUrl, movePortfolioItem(), photo, projectSchema (+3 more)

### Community 81 - "Store Reviews Schema"
Cohesion: 0.23
Nodes (9): public.notify_new_review(), public.review_stats(), reviews_notify, reviews_public_idx, public.notify_new_review(), public.review_stats(), reviews_notify, reviews_public_idx (+1 more)

### Community 82 - "Variants & Designs Schema"
Cohesion: 0.18
Nodes (13): custom_designs_user_idx, order_items_order_idx, order_items_product_idx, product_images_product_idx, product_variants_product_idx, product_variants_updated, public.colors, public.custom_designs (+5 more)

### Community 83 - "Docs: Deployment & Admin Setup"
Cohesion: 0.20
Nodes (11): check_rate_limit(), checkoutSchema (Zod), customer_profiles table, placeOrder server action, protect_profile_role trigger, Server Actions (Zod validation), Backups (PITR / pg_dump), Deployment & Operations (+3 more)

### Community 84 - "Unit Test Harness"
Cohesion: 0.17
Nodes (7): vitest@^5.1.0, vitest, link(), normalizeSocialLink(), query(), sent, tables

### Community 85 - "Checkout & Payments"
Cohesion: 0.23
Nodes (8): CheckoutPage(), dynamic, generateMetadata(), getDeliveryZones, getPaymentProvider(), onlinePaymentAvailable(), PaymentProvider, providers

### Community 86 - "Creator Public Profile"
Cohesion: 0.27
Nodes (10): CreatorPage(), generateMetadata(), revalidate, SOCIAL_LABEL, FollowButton(), CreatorViewTracker(), toggleFollow(), trackCreatorView() (+2 more)

### Community 87 - "WhatsApp Compose"
Cohesion: 0.23
Nodes (9): addDays(), build(), ComposeOrder, dayName(), forStatus(), Key, LABELS, Speed (+1 more)

### Community 88 - "Couple Options Schema"
Cohesion: 0.21
Nodes (4): cart_items_variant_opts_uniq, public.couple_line_options(), cart_items_variant_opts_uniq, public.couple_line_options()

### Community 89 - "Customer Addresses"
Cohesion: 0.29
Nodes (8): AddressesPage(), metadata, AddressForm(), AddressList(), deleteAddress(), saveAddress(), GOVERNORATES, Address

### Community 90 - "Bulk Orders & Quotations"
Cohesion: 0.18
Nodes (9): convertQuotation(), convertRequestToOrder(), deletePricingRule(), savePricingRule(), saveQuotation(), STATUSES, updateBulkRequest(), bulkPricingRuleSchema (+1 more)

### Community 91 - "Products & Categories Schema"
Cohesion: 0.18
Nodes (11): categories_updated, products_category_idx, products_name_ar_trgm, products_name_en_trgm, products_published_idx, products_sales_idx, public.categories, public.favorites (+3 more)

### Community 92 - "Orders & Inventory History Schema"
Cohesion: 0.18
Nodes (11): inventory_transactions_variant_idx, order_notes_order_idx, order_status_history_order_idx, orders_created_idx, orders_phone_idx, orders_status_idx, orders_user_idx, public.inventory_transactions (+3 more)

### Community 94 - "Discounts & Collections Schema"
Cohesion: 0.20
Nodes (10): collections_updated, discount_usage_code_phone_idx, discount_usage_code_user_idx, product_collections_collection_idx, public.campaigns, public.collections, public.discount_codes, public.discount_usage (+2 more)

### Community 95 - "Updated-At Triggers"
Cohesion: 0.20
Nodes (10): homepage_sections_updated, inventory_low_idx, inventory_updated, orders_updated, products_updated, public.homepage_sections, public.inventory, public.set_updated_at() (+2 more)

### Community 96 - "Docs: TPAC Club"
Cohesion: 0.33
Nodes (9): discount_codes / discount_usage tables, club_coupons table, club_ledger table, Gold Free-Delivery Perk (SHIP- codes), Club Points Earning Rule, Club Points Redemption (CLUB- codes), Club Tiers (Bronze/Silver/Gold), TPAC Club (loyalty program) (+1 more)

### Community 97 - "Bulk Requests Schema"
Cohesion: 0.22
Nodes (9): bulk_order_requests_status_idx, bulk_order_requests_updated, public.bulk_order_requests, public.quotations, public.uploaded_artwork, quotations_request_idx, quotations_updated, uploaded_artwork_bulk_idx (+1 more)

### Community 98 - "Docs: PWA & App"
Cohesion: 0.33
Nodes (7): App Manifest (src/app/manifest.ts), Capacitor Native Wrapper (future), Service Worker (public/sw.js), TPAC as an App (PWA), Design Tokens (amber #E3963C, pine #376352), i18n (ar RTL / en LTR dictionaries), Offline Fallback Page

### Community 99 - "Page Fade Transitions"
Cohesion: 0.60
Nodes (3): Template(), Template(), PageFade()

### Community 100 - "Group Layout & Fonts"
Cohesion: 0.33
Nodes (4): block, blockAr, kufi, script

### Community 101 - "Batch Product Creator"
Cohesion: 0.47
Nodes (5): BatchCreator(), L(), patch(), publishAll(), newItem()

### Community 102 - "Catalog Filters"
Cohesion: 0.53
Nodes (5): CatalogFilters(), setSingle(), toggleFlag(), toggleMulti(), update()

### Community 103 - "Cart Tables Schema"
Cohesion: 0.40
Nodes (5): cart_items_design_uniq, cart_items_variant_uniq, carts_updated, public.cart_items, public.carts

## Knowledge Gaps
- **25 isolated node(s):** `PGHOST`, `PGPORT`, `PGUSER`, `RFC-4180`, `Order Tracking (order number + phone)` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 696 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **49 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `Header, Search & Filters` to `Creator Studio & Actions`, `Designer & Group Order Forms`, `Auth, Session & Rate Limiting`, `Admin Form Components`, `Admin UI Primitives & Formatting`, `UI Libraries, i18n & Toasts`, `Cart & Checkout`, `Product Admin & Import`, `Supabase Client & Settings Actions`, `Group Orders & Design Storage`, `Admin i18n & Product Form`, `Catalog & Product Pages`, `Shared Hooks & Formatting`, `Admin Actions & Activity Log`, `Account Auth Pages`, `Order Notifications Dispatch`, `Locale Config & Admin Pages`, `WhatsApp Queue & Templates`, `TPAC Club App Layer`, `Studio Data & Design FAQ`, `Couple Options & Product View`, `Product Types & Printing Admin`, `Email Templates`, `Public Creators Showcase`, `Seasonal Theming`, `Env & Admin Supabase Config`, `Creator Profile & Design Editor`, `Size Finder & Charts`, `Footer, Contact & Nav`, `Homepage Sections`, `Admin Orders & Production`, `Print File Rendering`, `Root Locale Layout`, `Customer Dashboard & Product Cards`, `Type Editor & Uploads`, `PWA Install & Push Toggle`, `Dev Dependencies`, `Store Layout & Content`, `Runtime Dependencies`, `Design & Community Pages`, `Garment Mockup Links`, `Reviews`, `CMS Pages & Sitemap`, `Admin Creator Management`, `Order Status & Orders API`, `Designer Settings Actions`, `Portfolio Admin Actions`, `Checkout & Payments`, `Creator Public Profile`, `Customer Addresses`, `Bulk Orders & Quotations`, `Group Layout & Fonts`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **What connects `PGHOST`, `PGPORT`, `PGUSER` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Base Schema Setup Script` be split into smaller, more focused modules?**
  _Cohesion score 0.034880671387359036 - nodes in this community are weakly interconnected._
- **Why does `createClient()` connect `Supabase Client & Settings Actions` to `Creator Studio & Actions`, `Auth, Session & Rate Limiting`, `Admin Form Components`, `Admin UI Primitives & Formatting`, `Cart & Checkout`, `Product Admin & Import`, `Admin i18n & Product Form`, `Catalog & Product Pages`, `Shared Hooks & Formatting`, `Admin Actions & Activity Log`, `Account Auth Pages`, `Locale Config & Admin Pages`, `Studio Data & Design FAQ`, `Product Types & Printing Admin`, `Email Templates`, `Env & Admin Supabase Config`, `Admin Orders & Production`, `Customer Dashboard & Product Cards`, `Type Editor & Uploads`, `Store Layout & Content`, `Product Studio Stage`, `Design & Community Pages`, `Reviews`, `CMS Pages & Sitemap`, `Order Status & Orders API`, `Designer Settings Actions`, `Portfolio Admin Actions`, `Checkout & Payments`, `Customer Addresses`, `Bulk Orders & Quotations`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `Creator Studio & Actions` be split into smaller, more focused modules?**
  _Cohesion score 0.04832810867293626 - nodes in this community are weakly interconnected._
- **Why does `auth.users` connect `Creators Schema Patch` to `Group & Community Orders Schema`, `Bulk Requests Schema`, `Base Schema Setup Script`, `Creator Earnings Migration`, `Cart Tables Schema`, `Order Placement & Inventory SQL`, `Local DB & RLS Testing`, `Variants & Designs Schema`, `Customer Profiles & Addresses Schema`, `TPAC Club Loyalty Schema`, `Auth Triggers & DB Functions`, `Products & Categories Schema`, `Orders & Inventory History Schema`, `Discounts & Collections Schema`, `Updated-At Triggers`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Should `Designer & Group Order Forms` be split into smaller, more focused modules?**
  _Cohesion score 0.04784688995215311 - nodes in this community are weakly interconnected._