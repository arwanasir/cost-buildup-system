# Selling the Import Cost Build-up product on skylinkict.com

Plan for presentation. Companion to `MULTI_TENANCY_DESIGN.md` (technical detail).

## 1. What the company wants (as understood)
A visitor opens Products, picks our product, fills the cart form, pays through Chapa, and receives an email to launch their own copy of the product. Each customer company must be isolated from every other.

## 2. What already exists on the website (observed)
- Products are sold as hosted monthly subscriptions in tiers (users, units or students) with cycle discounts: quarterly 5%, 6 months 10%, yearly 20%.
- Cart form: name, email, phone, company, notes, then a choice of "Pay Online via Chapa" or "Request Formal Quotation".
- Chapa checkout works and shows the amount to pay. It adds a fee to the cart total (cart ETB 115,000 became ETB 117,875 at Chapa).
- Our product slots in as a third item under Business Tools.

## 3. The proposal: who does what
| Website (web team) | Our product |
|---|---|
| Product page, tiers, prices, cart, form | Multi-tenant application |
| Takes payment through Chapa and keeps billing history | Provisioning API, called by the website after payment |
| Tells our product what was bought | Creates the customer's workspace and first admin |
| Calls renew / suspend when a subscription changes | Enforces user limit and paid-until date |

One payment system (the website's), one customer record per product. We do not build a second payment flow.

## 4. The customer journey
1. Customer opens our product page, chooses tier and billing cycle, adds to cart.
2. Cart form gets **one new field: the workspace address** (for example `acme` giving `acme.<our domain>`), checked live for availability so nobody pays for a taken name.
3. Customer pays on Chapa.
4. Chapa confirms to the website's server (webhook), which verifies the payment with Chapa.
5. The website calls our provisioning API with: order id, company name, admin email, workspace address, tier, user limit, cycle, paid-until date.
6. We create the workspace and send an **activation email with a one-time link**.
7. The customer clicks it. That proves the email is theirs (this is the verification step), they set a password, and they land in their own product.

Why activation link and not an emailed password: a password in an email can be forwarded or read later, and the link expires. Why pay then verify: the website's checkout already goes straight to payment. If the company wants verify-then-pay instead, the same API works; only the website's form step changes.

## 5. What we must build (in order)
1. **Multi-tenancy** (in progress, step 1 done): isolation enforced by the database, tenant on every table, files, jobs and ERP settings per tenant.
2. **Subscription state per tenant:** plan, user limit, paid-until date, status. Enforce the limit and expiry in the app, with a grace period and read-only mode before suspension.
3. **Provisioning API** for the website: create, renew, change plan, suspend, reactivate, check workspace address availability. Secured with a secret key, safe to call twice for the same order, every call logged.
4. **Activation flow and workspace login** by address.
5. **Email delivery** through a transactional email service (activation, renewal and expiry notices).
6. **Production hosting** with paid database, backups, monitoring and a domain with wildcard DNS (`*.<our domain>`).
7. **Product page content** for the web team: description, screenshots, tier table, FAQ.
8. **Proof and safety:** cross-tenant leak test suite, load test, security review.

## 6. Decisions needed (company)
| # | Decision | My recommendation |
|---|---|---|
| 1 | Tiers: by what? | By number of users (the ERP precedent), for example 5 / 15 / 40, plus a custom quote tier |
| 2 | Prices | Company decides; reuse the 5/10/20% cycle discounts |
| 3 | What "Quantity" means in the cart | Clarify: ERP shows quantity 2 at ETB 57,500 each; for us quantity should mean number of cycles or be fixed at 1 |
| 4 | Free trial | Short trial (14 days) with no payment, using the existing quote and demo habit |
| 5 | Order: pay then verify, or verify then pay | Pay, then activation link (above) |
| 6 | Customer's own domain | Not in the first release; workspace addresses only |
| 7 | What happens on non-payment | Warning, grace period, read-only, then suspension; data kept for a set period |
| 8 | Data location and retention promises | Needs company/legal answer before selling |
| 9 | Terms of service, privacy policy, refund policy | Required on the product page and checkout |

## 7. Questions for the web team
1. What is the site built with, and can their server call an API of ours and receive our responses?
2. Where does the Chapa webhook land today, and who handles confirmed payments?
3. Can the cart form get a new field, and can it call an availability check as the user types?
4. Which domain will our app live on, and who manages its DNS?
5. Where is the customer's order history stored?

## 8. Risks
- Free hosting is not acceptable once customers pay (sleeping server, no real backups).
- Payment confirmed but provisioning fails: the website must retry, and we must make the call safe to repeat.
- Tenant isolation bug leaking data between customers: mitigated by database-level enforcement and the leak test suite before launch.
- Email going to spam: use a verified sending domain.
- Fee on top of the cart total at Chapa: confirm it is intended and shown to the customer.

## 9. Delivery phases
| Phase | Result | Effort |
|---|---|---|
| A. Multi-tenancy complete | Isolated workspaces, proven by tests | largest |
| B. Subscriptions and provisioning API | Website can create and manage customers | medium |
| C. Activation, email, hosting | Real customer can pay and launch | medium |
| D. Product page and integration with the website | Visible on skylinkict.com | small, depends on web team |
| E. Hardening | Load test, security review, backups, policies | medium |

Launch pilot: two or three friendly customers before public sale.
