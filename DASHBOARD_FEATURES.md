# Rafftar — Dashboard Feature Requirements & SDK Implementation Guide

This document covers what to build in all three dashboards, which service owns each
feature, and exactly how the `rafftar-auth-sdk` is used in each service.

---

## SDK Integration Pattern (applies to all services)

Every microservice (Catalog, RFQ, Warehouse, Supplier, Finance, etc.) follows this
identical pattern. The auth server is only called for login/register/OTP. After that,
JWTs are verified locally.

```typescript
// In every microservice — install once, use everywhere
import { RafftarAuth } from '@rafftar/auth-sdk';

const auth = new RafftarAuth({
  jwtSecret: process.env.JWT_SECRET,
  issuer: 'rafftar-auth-server',
  audience: 'rafftar-seller', // or 'rafftar-buyer' or 'rafftar-admin'
  authServerUrl: process.env.AUTH_SERVER_URL, // only needed for permission checks
});

// On every protected route:
router.get('/rfqs', auth.require({ platform: 'seller' }), handler);
// req.user is now set: { sub, email, orgId, platform, isPlatformAdmin,
//                        hasSellerAccess, hasBuyerAccess, sessionId }

// When you need a permission check (Gate 2–5):
const result = await auth.checkPermission({
  userId: req.user.sub,
  orgId: req.user.orgId,
  moduleKey: 'rfq',
  actionKey: 'write',
  // Optional: for dept-scoped resources
  resourceDepartmentId: rfq.departmentId,
  // Optional: for manage-up prevention (Gate 5)
  targetUserId: rfq.createdByUserId,
});
if (!result.allowed) return res.status(403).json({ error: 'Forbidden', gate: result.gate });
```

### JWT verification is local (zero latency)
`auth.require()` never calls the auth server. It verifies the JWT signature, `iss`, `aud`,
and `exp` using the shared `jwtSecret`. No network call = zero extra latency per request.

### Permission check is remote (only when needed)
`auth.checkPermission()` calls `POST /permissions/check` on the auth server.
This runs all 5 gates. Cache results per `(userId, moduleKey, actionKey, orgId)` for
30–60 seconds in Redis to avoid repeat calls on the same request context.

### Platform admin bypass
`isPlatformAdmin: true` in the JWT short-circuits all gates. The SDK checks this flag
locally before calling `checkPermission`. No network call for admin bypass.

---

## Admin Dashboard (Internal)

Audience: `rafftar-admin`  
Users: Platform superadmins, internal Rafftar staff  
Auth Server endpoint: `POST /auth/login` with `platform: admin`

### Authentication
- Login with email + password
- OTP-based 2FA (optional, enforced by org policy)
- Platform admin flag (`isPlatformAdmin: true`) required for all admin routes
- Session management: view all active sessions, revoke individual sessions

### Organization Management
Service: **Auth Server** (`/admin/organizations`)

| Feature | Endpoint | RBAC |
|---|---|---|
| List all organizations | `GET /admin/organizations` | `isPlatformAdmin` |
| View org details | `GET /admin/organizations/:id` | `isPlatformAdmin` |
| Update org status | `PUT /admin/organizations/:id` | `isPlatformAdmin` |
| Suspend org | `PATCH /admin/organizations/:id/suspend` | `isPlatformAdmin` |
| Close org | `PATCH /admin/organizations/:id/close` | `isPlatformAdmin` |
| View org modules | `GET /organizations/:id/modules` | `isPlatformAdmin` |
| Enable module for org | `POST /organizations/:id/modules` | `isPlatformAdmin` |
| Disable module for org | `DELETE /organizations/:id/modules/:moduleId` | `isPlatformAdmin` |

### User Management
Service: **Auth Server** (`/admin/users`)

| Feature | Endpoint | RBAC |
|---|---|---|
| List all users | `GET /admin/users` | `isPlatformAdmin` |
| View user profile | `GET /admin/users/:id` | `isPlatformAdmin` |
| Activate/deactivate user | `PATCH /admin/users/:id/status` | `isPlatformAdmin` |
| View user sessions | `GET /admin/users/:id/sessions` | `isPlatformAdmin` |
| Revoke user sessions | `DELETE /admin/users/:id/sessions` | `isPlatformAdmin` |
| View user's effective permissions | `GET /admin/permissions/effective/:userId` | `isPlatformAdmin` |
| View user's role assignments | `GET /users/:id/roles` | `isPlatformAdmin` |

### RBAC Management
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| List/create/edit global roles | `/roles` CRUD | System roles are read-only |
| Assign permissions to role | `POST /roles/:id/permissions` | Bulk upsert |
| List all modules | `GET /modules` | |
| Toggle module active status | `PUT /modules/:id` | Global kill switch |
| List all actions | `GET /actions` | |

### Department & Team Management (per org)
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| View org department tree | `GET /organizations/:id/departments/tree` | |
| Create/update/reparent dept | Departments CRUD | |
| View org teams | `GET /organizations/:id/teams` | |
| Create/archive teams | Teams CRUD | |
| Add/remove team members | `POST /organizations/:id/teams/:id/members` | |

### Onboarding & KYC Review
Service: **Supplier Service**  
SDK usage: `auth.require({ platform: 'admin' })` on all routes

| Feature | SDK call | RBAC |
|---|---|---|
| List pending onboarding | `GET /admin/onboarding/pending` | `isPlatformAdmin` |
| View onboarding details | `GET /admin/onboarding/:id` | `isPlatformAdmin` |
| Approve supplier | `PUT /admin/onboarding/:id/approve` | `isPlatformAdmin` |
| Reject with reason | `PUT /admin/onboarding/:id/reject` | `isPlatformAdmin` |
| Request more info | `POST /admin/onboarding/:id/request-info` | `isPlatformAdmin` |

```typescript
// In Supplier Service
router.put('/admin/onboarding/:id/approve',
  auth.require({ platform: 'admin' }),
  auth.requirePlatformAdmin(), // short-circuits: isPlatformAdmin check locally
  approveHandler
);
```

### Factory Verification
Service: **Supplier Service**  
SDK: same as above

| Feature | Notes |
|---|---|
| List factories | Filter by verified/unverified |
| View factory details | Documents, capacity, audit history |
| Verify factory | Sets verified status |

### Catalog Administration
Service: **Catalog Service**  
SDK: `auth.require({ platform: 'admin' })`

| Feature | RBAC |
|---|---|
| Browse all catalogs | Platform admin bypass |
| Create catalog template | Platform admin bypass |
| Edit/delete catalog | Platform admin bypass |

### Audit Logs
Service: **Auth Server**

| Feature | Endpoint |
|---|---|
| Browse audit trail | `GET /admin/audit?action=&from=&to=&orgId=` |
| View single audit entry | `GET /admin/audit/:id` |
| Export audit log | `GET /admin/audit/export` (CSV/JSON) |

### Dashboard Stats
Service: **Admin BFF (API Gateway)**  
This service aggregates across multiple services and is NOT the auth server.

| Feature | Aggregates from |
|---|---|
| Platform stats | Auth server + RFQ service + Order service |
| Recent activity feed | Audit logs + RFQ events + Order events |
| Organization health scores | Multiple services |

---

## Buyer Dashboard

Audience: `rafftar-buyer`  
Users: Procurement managers, buyers, analysts  
Auth Server endpoint: `POST /auth/login` with `platform: buyer`  
`has_buyer_access: true` required on the user row

### Authentication & Profile
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| Register | `POST /auth/register` | Buyer-specific onboarding flow |
| Login with email+password | `POST /auth/login` | Returns `rafftar-buyer` JWT |
| OTP-based login | `POST /auth/send-otp` + `/auth/verify-otp` | Phone-based |
| Refresh token | `POST /auth/refresh` | Per-platform rotation |
| Logout | `POST /auth/logout` | Revokes current session |
| View profile | `GET /auth/me` | |
| Update profile | `PUT /auth/me` | Name, phone, avatar |
| Change password | `PUT /auth/change-password` | |
| Forgot/reset password | `POST /auth/forgot-password` + `/auth/reset-password` | |
| Setup password (invited) | `POST /auth/setup-password` | For invited staff |
| View active sessions | `GET /sessions` | Shows buyer sessions only |
| Revoke a session | `DELETE /sessions/:id` | |

### Organization Profile
Service: **Auth Server** (if org_owner)

| Feature | Notes |
|---|---|
| View org details | Buyer's own organization |
| Update org profile | name, logo, address — org_owner only |
| Invite staff members | `POST /auth/invite` with `platform_access: buyer` |
| View/manage departments | Own org's department tree |
| View/manage teams | Own org's teams |

### My Role & Permissions
Service: **Auth Server**

| Feature | Notes |
|---|---|
| View my roles | What roles am I assigned? |
| View my effective permissions | What can I actually do? |
| View my department | Which dept am I in? |
| View my teams | Which teams am I part of? |

### RFQ (Request for Quotation)
Service: **RFQ Service**  
SDK: `auth.require({ platform: 'buyer' })`

| Feature | SDK permission check | Minimum role |
|---|---|---|
| Create RFQ | `moduleKey: 'rfq', actionKey: 'write'` | Staff |
| List my RFQs | `moduleKey: 'rfq', actionKey: 'read'` | Read Only |
| View RFQ details | `moduleKey: 'rfq', actionKey: 'read'` | Read Only |
| Edit RFQ (draft only) | `moduleKey: 'rfq', actionKey: 'write'` | Staff |
| Cancel RFQ | `moduleKey: 'rfq', actionKey: 'write'` | Staff |
| Approve RFQ (dept mgr) | `moduleKey: 'rfq', actionKey: 'approve', resourceDeptId: rfq.deptId` | Dept Manager |
| View RFQ responses | `moduleKey: 'rfq', actionKey: 'read'` | Staff |
| Award an RFQ | `moduleKey: 'rfq', actionKey: 'award'` | Org Admin |
| Export RFQ data | `moduleKey: 'rfq', actionKey: 'export'` | Org Admin |

```typescript
// In RFQ Service — approve requires dept scope check (Gate 4)
router.put('/rfqs/:id/approve',
  auth.require({ platform: 'buyer' }),
  async (req, res) => {
    const rfq = await rfqRepo.findById(req.params.id);
    const result = await auth.checkPermission({
      userId: req.user.sub,
      orgId: req.user.orgId,
      moduleKey: 'rfq',
      actionKey: 'approve',
      resourceDepartmentId: rfq.departmentId, // Gate 4: must have role covering this dept
    });
    if (!result.allowed) return res.status(403).json({ error: 'Forbidden', gate: result.gate });
    // proceed with approval
  }
);
```

### Product Catalog (Browse)
Service: **Catalog Service**  
SDK: `auth.require({ platform: 'buyer' })`

| Feature | Permission check |
|---|---|
| Browse catalog | `moduleKey: 'catalog', actionKey: 'read'` |
| Search products | `moduleKey: 'catalog', actionKey: 'read'` |
| Save to favorites | No permission check (local state) |
| Request quote for product | Triggers RFQ creation |

### Orders
Service: **Order Service**  
SDK: `auth.require({ platform: 'buyer' })`

| Feature | Permission check |
|---|---|
| View purchase orders | `moduleKey: 'orders', actionKey: 'read'` |
| Create purchase order | `moduleKey: 'orders', actionKey: 'write'` |
| Approve purchase order | `moduleKey: 'orders', actionKey: 'approve', resourceDeptId` |
| Track delivery status | `moduleKey: 'orders', actionKey: 'read'` |
| Raise dispute/issue | `moduleKey: 'orders', actionKey: 'write'` |

### Auctions
Service: **Auction Service**  
SDK: `auth.require({ platform: 'buyer' })`

| Feature | Permission check |
|---|---|
| View active auctions | `moduleKey: 'auction', actionKey: 'read'` |
| Place bid | `moduleKey: 'auction', actionKey: 'bid'` |
| View my bids | `moduleKey: 'auction', actionKey: 'read'` |

### Finance & Invoices
Service: **Finance Service**  
SDK: `auth.require({ platform: 'buyer' })`

| Feature | Permission check |
|---|---|
| View invoices | `moduleKey: 'finance', actionKey: 'read'` |
| Approve invoice | `moduleKey: 'finance', actionKey: 'approve'` |
| Download statement | `moduleKey: 'finance', actionKey: 'export'` |
| View payment history | `moduleKey: 'finance', actionKey: 'read'` |

### Reports & Analytics
Service: **Reports Service**  
SDK: `auth.require({ platform: 'buyer' })`

| Feature | Permission check |
|---|---|
| Spend analytics | `moduleKey: 'reports', actionKey: 'read'` |
| Supplier performance | `moduleKey: 'reports', actionKey: 'read'` |
| Export reports | `moduleKey: 'reports', actionKey: 'export'` |

---

## Seller Dashboard

Audience: `rafftar-seller`  
Users: Supplier owners, sales managers, warehouse staff, factory managers  
Auth Server endpoint: `POST /auth/login` with `platform: seller`  
`has_seller_access: true` required on the user row

### Authentication & Profile
Same as Buyer — all auth endpoints are shared on the auth server.
`platform: seller` in login request returns `rafftar-seller` JWT.

### KYC & Onboarding
Service: **Supplier Service / Onboarding Service**  
SDK: `auth.require({ platform: 'seller' })`

Sellers go through a KYC process before they can operate. The auth server stores the
org status (`active` | `suspended`). The detailed KYC workflow lives in the Supplier service.

| Feature | Notes |
|---|---|
| Submit KYC documents | Upload business registration, tax cert, etc. |
| View KYC status | Pending / Under review / Approved / Rejected |
| Respond to info requests | Admin can request additional information |
| Get notified of approval | Email/SMS via auth server notification system |

### Organization Profile
Service: **Auth Server**

| Feature | Notes |
|---|---|
| View seller org profile | Company details, verification status |
| Update org profile | org_owner only |
| Invite staff | `POST /auth/invite` with `platform_access: seller` |
| Manage staff roles | Assign `Warehouse Staff`, `Sales Manager`, etc. |
| Department management | Create Finance, Warehouse, Sales departments |
| Team management | "Mumbai Warehouse Team", "RFQ Response Team" |

### Staff Role Assignment
Service: **Auth Server**  
A seller org admin manages their own staff's roles and department scoping.

```typescript
// In Auth Server — seller org admin assigns Warehouse Staff role scoped to Warehouse dept
POST /users/:userId/roles
{
  "roleId": "warehouse-staff-role-id",
  "departmentId": "mumbai-warehouse-dept-id",  // Gate 4 scope
  "expiresAt": null                             // permanent
}
// This user can now only operate within the Mumbai Warehouse dept
```

### RFQ Response (Bidding)
Service: **RFQ Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check |
|---|---|
| View open RFQs | `moduleKey: 'rfq', actionKey: 'read'` |
| Submit bid/quote | `moduleKey: 'rfq', actionKey: 'bid'` |
| Edit quote (before deadline) | `moduleKey: 'rfq', actionKey: 'write'` |
| View bid history | `moduleKey: 'rfq', actionKey: 'read'` |
| View awarded RFQs | `moduleKey: 'rfq', actionKey: 'read'` |
| Accept/decline award | `moduleKey: 'rfq', actionKey: 'write'` |

### Product Catalog Management
Service: **Catalog Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check |
|---|---|
| Create product listing | `moduleKey: 'catalog', actionKey: 'write'` |
| Edit product details | `moduleKey: 'catalog', actionKey: 'write'` |
| Set pricing | `moduleKey: 'catalog', actionKey: 'write'` |
| Upload product images | `moduleKey: 'catalog', actionKey: 'write'` |
| Publish/unpublish | `moduleKey: 'catalog', actionKey: 'write'` |
| View catalog analytics | `moduleKey: 'catalog', actionKey: 'read'` |

### Order Fulfillment
Service: **Order Service / Warehouse Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check | Notes |
|---|---|---|
| View incoming orders | `moduleKey: 'orders', actionKey: 'read'` | |
| Accept order | `moduleKey: 'orders', actionKey: 'write'` | |
| Update fulfillment status | `moduleKey: 'warehouse', actionKey: 'write'` | |
| Mark dispatched | `moduleKey: 'warehouse', actionKey: 'write'` | |
| Upload dispatch documents | `moduleKey: 'warehouse', actionKey: 'write'` | |
| View order disputes | `moduleKey: 'orders', actionKey: 'read'` | |
| Respond to disputes | `moduleKey: 'orders', actionKey: 'write'` | |

### Warehouse Management
Service: **Warehouse Service**  
SDK: `auth.require({ platform: 'seller' })`, `resourceDepartmentId` = warehouse dept

```typescript
// In Warehouse Service — staff can only access their scoped warehouse dept
router.post('/warehouses/:id/stock',
  auth.require({ platform: 'seller' }),
  async (req, res) => {
    const warehouse = await warehouseRepo.findById(req.params.id);
    const result = await auth.checkPermission({
      userId: req.user.sub,
      orgId: req.user.orgId,
      moduleKey: 'warehouse',
      actionKey: 'write',
      resourceDepartmentId: warehouse.departmentId, // Gate 4: warehouse staff only
    });
    if (!result.allowed) return res.status(403).json({ error: 'Forbidden' });
    // proceed
  }
);
```

| Feature | Permission check | Notes |
|---|---|---|
| Manage stock levels | `moduleKey: 'warehouse', actionKey: 'write'` | Dept scoped |
| Stock in/out tracking | `moduleKey: 'warehouse', actionKey: 'write'` | |
| View inventory reports | `moduleKey: 'warehouse', actionKey: 'read'` | |
| Manage warehouse locations | `moduleKey: 'warehouse', actionKey: 'write'` | |

### Factory Management
Service: **Supplier Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check |
|---|---|
| Register factory | `moduleKey: 'onboarding', actionKey: 'write'` |
| View factory details | `moduleKey: 'onboarding', actionKey: 'read'` |
| Update factory capacity | `moduleKey: 'onboarding', actionKey: 'write'` |
| Upload certifications | `moduleKey: 'onboarding', actionKey: 'write'` |
| View factory verification status | `moduleKey: 'onboarding', actionKey: 'read'` |

### Auction (as seller)
Service: **Auction Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check |
|---|---|
| Create reverse auction | `moduleKey: 'auction', actionKey: 'write'` |
| Award bidder | `moduleKey: 'auction', actionKey: 'award'` |
| View auction results | `moduleKey: 'auction', actionKey: 'read'` |

### Finance (seller side)
Service: **Finance Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check |
|---|---|
| View payment receipts | `moduleKey: 'finance', actionKey: 'read'` |
| View outstanding invoices | `moduleKey: 'finance', actionKey: 'read'` |
| Export financial reports | `moduleKey: 'finance', actionKey: 'export'` |

### Reports & Analytics
Service: **Reports Service**  
SDK: `auth.require({ platform: 'seller' })`

| Feature | Permission check |
|---|---|
| Revenue analytics | `moduleKey: 'reports', actionKey: 'read'` |
| Order fulfillment rates | `moduleKey: 'reports', actionKey: 'read'` |
| Buyer activity report | `moduleKey: 'reports', actionKey: 'read'` |
| Export reports | `moduleKey: 'reports', actionKey: 'export'` |

---

## Role → Dashboard Feature Mapping

| Role | Admin Dashboard | Buyer Dashboard | Seller Dashboard |
|---|---|---|---|
| Super Admin | Full access everywhere | N/A | N/A |
| Org Owner | Manage their org | All buyer features | All seller features |
| Org Admin | Manage their org's users/RBAC | Manage staff, invite, assign roles | Manage staff, invite, assign roles |
| Dept Manager | View their dept | Approve RFQs/orders for their dept | Manage warehouse/factory for their dept |
| Staff | N/A | Create/edit RFQs, place orders, bid | Submit quotes, update stock |
| Read Only | N/A | View only — no creates or approvals | View only |

---

## Module → Service Mapping

| Module Key | Service | Notes |
|---|---|---|
| `rfq` | RFQ Service | Both buyer (create) and seller (respond) |
| `orders` | Order Service | Buyer creates, seller fulfills |
| `catalog` | Catalog Service | Buyer browses, seller manages |
| `auction` | Auction Service | Both buyer and seller participate |
| `warehouse` | Warehouse Service | Seller only |
| `kyc` | Supplier/Onboarding Service | Seller onboarding + admin review |
| `onboarding` | Supplier/Onboarding Service | Factory registration |
| `finance` | Finance Service | Both buyer and seller |
| `reports` | Reports Service | Both buyer and seller |
| `rbac` | Auth Server | Admin only — managing roles/permissions |

---

## Key SDK Patterns Summary

```typescript
// 1. Local JWT verification (zero latency — no auth server call)
auth.require({ platform: 'buyer' })

// 2. Platform admin bypass (local check on isPlatformAdmin flag)
auth.requirePlatformAdmin()

// 3. Module + action permission check (calls auth server)
await auth.checkPermission({ userId, orgId, moduleKey, actionKey })

// 4. Dept-scoped permission check (Gate 4 — hierarchical)
await auth.checkPermission({ userId, orgId, moduleKey, actionKey, resourceDepartmentId })

// 5. Manage-up prevention (Gate 5)
await auth.checkPermission({ userId, orgId, moduleKey, actionKey, targetUserId })

// 6. Module enabled for org (Gate 3 — included automatically in checkPermission)
// No separate call needed — Gate 3 runs inside checkPermission on the auth server

// 7. Org module enablement check without permission (e.g. feature toggle)
await auth.isModuleEnabled({ orgId, moduleKey })
// → calls GET /organizations/:orgId/modules/:moduleKey/check on auth server
```
