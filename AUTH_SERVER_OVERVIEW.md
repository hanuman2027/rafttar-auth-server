# Rafftar Auth Server — Product Overview

**What it does:** Handles every aspect of "who you are and what you can do" across the entire Rafftar platform. Every app (buyer portal, seller portal, admin panel, warehouse app) talks to this server to verify identity and check permissions before allowing any action.

---

## Platforms Supported

| Platform | Who Uses It |
|---|---|
| **Buyer** | Companies purchasing goods on Rafftar |
| **Seller** | Suppliers and vendors listing products |
| **Admin** | Rafftar internal team managing the platform |
| **Warehouse** | Warehouse staff managing inventory and logistics |

A single user can have access to multiple platforms (e.g., a seller who also manages a warehouse).

---

## 1. Login & Registration

### How users get in

**Self-Registration (Buyer & Seller only)**
- User fills in email, password, full name
- Account is created but email must be verified before full access
- Seller registration also creates an organization automatically

**Admin Creates User**
- Platform admin creates accounts for warehouse staff and internal users
- User receives credentials directly — no email verification step needed

**Invitation**
- An org admin sends an invite email to a new team member
- New member clicks the link, sets their password, and their account is activated instantly

### Login Flow
1. User enters email + password + selects platform
2. System checks credentials, account status, and platform access
3. On success: secure tokens (cookies) are set — no passwords stored client-side
4. User stays logged in until they log out or the session expires

### Password Rules
- Minimum 8 characters
- Must include: uppercase, lowercase, number, special character

### Forgot Password
1. User enters email → receives reset link
2. Clicks link → enters new password
3. All other active sessions are revoked for security

---

## 2. Sessions (Active Devices)

Each login creates a **session** — a record of which device/browser is logged in.

- Users can see all their active sessions (device, IP address, last activity)
- Users can revoke any specific session (e.g., "log out my old phone")
- Users can revoke all sessions at once ("log out everywhere")
- Admins can force-revoke all sessions for any user (e.g., when offboarding)

---

## 3. Organizations

Every user belongs to an organization. Organizations have types:

| Type | Description |
|---|---|
| **Seller** | A vendor/supplier company |
| **Buyer** | A procurement company |
| **Internal** | Rafftar's own teams |
| **Warehouse** | A warehouse operation unit |

### Organization Lifecycle
- **Active** — fully operational
- **Suspended** — temporarily blocked; all members are locked out immediately
- **Closed** — permanently shut down; all sessions revoked

> Suspending or closing an org instantly logs out all its members.

---

## 4. Invitations

How new team members are onboarded:

1. Org admin sends invite to an email address
2. System generates a secure invite link (valid for 72 hours)
3. Invitee clicks link, sets their name and password
4. Account is immediately active — no extra steps
5. Admin can revoke a pending invite at any time

Invites can specify:
- Which platform the user gets access to (buyer / seller / warehouse / both)
- Which role they'll receive on joining

---

## 5. OTP (One-Time Passwords via SMS)

Used for phone verification and extra security:

- User requests OTP on their phone number
- 6-digit code sent via SMS (expires in 2 minutes)
- Up to 10 attempts allowed before lockout
- Works before account creation (e.g., during registration)

---

## 6. Roles & Permissions (RBAC)

This is the system that controls **who can do what**.

### Built-in System Roles

| Role | Level | Who It's For |
|---|---|---|
| Super Admin | Highest | Rafftar platform admins |
| Org Owner | High | The founder/owner of an organization |
| Org Admin | High | Organization administrators |
| Dept Manager | Mid | Manages a specific department |
| Staff | Standard | Regular employees |
| Read Only | Low | View access only |
| Warehouse Manager | Mid | Manages warehouse operations & staff |
| Warehouse Operator | Standard | Picks, receives, and moves inventory |
| Warehouse Viewer | Low | Read-only access to warehouse data |

Orgs can also create **custom roles** beyond these (e.g., "Finance Approver", "Senior Buyer").

### Feature Modules

Permissions are organized around 10 feature areas:

| Module | What It Covers |
|---|---|
| RFQ | Request for quotation workflows |
| Orders | Order processing and fulfillment |
| Catalog | Product listings and specifications |
| Auction | Bidding and auction management |
| Warehouse | Inventory, GRNs, putaway, picking |
| KYC | Identity verification and compliance |
| Onboarding | New user and org onboarding flows |
| Finance | Financial operations |
| Reports | Analytics and reporting dashboards |
| RBAC | Role and permission management |

### Permission Actions

Each module can be granted specific actions:

`Read` · `Write` · `Delete` · `Approve` · `Bid` · `Award` · `Invite` · `Export`

Example: A "Finance Approver" role might have `Approve` on the Finance module but only `Read` on Orders.

### The 5-Gate Permission Check

Every protected action passes through 5 automatic checks:

| Gate | Check |
|---|---|
| 1 | Is the user's account active? Is their session valid? |
| 2 | Does their role grant the required action on the required module? |
| 3 | Has the organization enabled that module? |
| 4 | If the role is dept-scoped, does it cover the target department? |
| 5 | Is the user trying to assign permissions higher than their own? (prevented) |

All 5 must pass. Platform admins skip all gates.

### Per-Organization Module Control

Each feature module can be turned on or off **per organization**:
- Admin enables Warehouse module for Org A — only Org A can use warehouse features
- Admin disables Auction for Org B — Org B users cannot access auctions regardless of their role

There is also a **global kill switch** per module (admin can disable a module across all orgs).

---

## 7. Departments

Organizations can have a **department hierarchy** (org chart):

```
Company
├── Operations
│   ├── Warehouse
│   └── Logistics
└── Finance
    ├── Accounts Payable
    └── Accounts Receivable
```

- Departments can be nested to any depth
- Roles can be **scoped to a department** — a Finance Manager role only applies within Finance and its sub-departments
- Departments can be moved, renamed, or archived
- Deleting a department is always soft — history is preserved

---

## 8. Teams

Teams are **operational groups** within an organization — for routing, notifications, and task assignment. They have **no effect on permissions**.

| Team Type | Description |
|---|---|
| Functional | Permanent team within a department |
| Project | Temporary team for a specific deliverable |
| Cross-Department | Spans multiple departments |

Members have a team role (Lead / Member / Observer) — this is informational only, not a permission role.

---

## 9. Warehouse User Flow

Since warehouse users are created by the admin (not self-registered):

1. Admin creates a **Warehouse Organization** (orgType = warehouse)
2. Admin creates a **Warehouse User** via the admin dashboard (fills email + password + assigns to warehouse org)
3. User receives credentials and logs in on the warehouse platform
4. Admin assigns the appropriate warehouse role (Manager / Operator / Viewer)
5. User can now perform warehouse operations based on their role

---

## 10. Security Features

| Feature | How It Works |
|---|---|
| **Tokens** | Short-lived access tokens (15 min) + longer refresh tokens (7 days) stored as secure httpOnly cookies — never exposed to JavaScript |
| **Password storage** | Passwords are hashed (bcrypt) — never stored in plain text |
| **Token hashing** | Refresh tokens and OTPs are stored as SHA-256 hashes — raw values never in the database |
| **Soft deletes** | Users and orgs are never hard-deleted — data preserved for legal and financial audit |
| **Audit trail** | Every record tracks who created it, when, and who last modified it |
| **Rate limiting** | Login, registration, password reset, OTP — all rate-limited to prevent abuse |
| **Manage-up prevention** | A user cannot assign a role more powerful than their own |
| **Session revocation** | Suspending/offboarding a user instantly revokes all their sessions across all devices |

---

## 11. Standard API Responses

Every API response follows the same structure:

```
✅ Success:  { success: true,  message: "...", data: {...} }
❌ Failure:  { success: false, message: "...", errors: {...} }
```

Common status codes: `200 OK` · `201 Created` · `204 No Content` · `400 Validation Error` · `401 Not Logged In` · `403 No Permission` · `404 Not Found` · `409 Conflict` · `429 Too Many Requests`

---

## Summary

The Rafftar Auth Server is a complete identity and access management system that:

- Supports **4 platforms** with isolated access controls
- Handles **all login, registration, password, and session workflows**
- Provides **fine-grained RBAC** with role inheritance, department scoping, and 5-gate permission enforcement
- Manages **organizations, departments, and teams** with full hierarchy support
- Supports **warehouse users** created and managed exclusively by platform admins
- Ensures **no data is ever permanently deleted** for compliance
- Is **rate-limited and hardened** against common abuse patterns
