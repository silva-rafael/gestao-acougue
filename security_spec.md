# Security Specification & Dirty Dozen Audit

## 1. Data Invariants
1. **No Unauthenticated PII Access**: `customers`, `sales`, `fiados`, `stockMovements`, `users`, and `staff` contain PII or internal financial records and are never readable or listable by unauthenticated users.
2. **Wholesale Cost Isolation**: `productCosts` is strictly restricted to active `staff` and `admins`. Customers browsing `products` never see wholesale cost margins.
3. **Zero Self-Assigned Roles**: Users cannot create or mutate `staff/{uid}` or `admins/{uid}` documents for themselves, nor set role flags on `users/{uid}`.
4. **Master Gate on Subcollections**: `sales/{saleId}/items/{itemId}` and `onlineOrders/{orderId}/items/{itemId}` verify parent existence (`exists` / `existsAfter`) and parent ownership (`customerUid == request.auth.uid` or `isStaff()`).
5. **Terminal State Locking**: Once a `fiado` reaches `status == 'paid'` or an `onlineOrder` reaches `status in ['completed', 'cancelled']`, standard staff/customer updates are blocked unless performed by `isAdmin()`.
6. **Strict Schema & Size Limits**: Every document write validates exact key sets (`hasAll` + `hasOnly`), data types, numeric bounds, regex patterns, and server-side `request.time` timestamps.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unverified Email Spoof**: Attacker signs in with `email: "rafaelribeirodasilva7@gmail.com"` and `email_verified: false` attempting to write to `products`.
2. **Shadow Field Injection on Product**: Staff attempts to create a `products/{id}` doc with an extra ghost field `isVerified: true`.
3. **ID Poisoning**: Attacker attempts `get` or `create` at `/products/${'a'.repeat(300)}` or `/products/bad$id!`.
4. **Self-Privilege Escalation**: Authenticated customer writes `/staff/${uid}` with `role: 'manager', active: true`.
5. **PII Blanket List on Customers**: Authenticated non-staff user runs `list` on `/customers`.
6. **Cross-Customer Order Snooping**: Customer A tries `get` or `list` on `/onlineOrders` without filtering `customerUid == auth.uid` or reads Customer B's order.
7. **Order Status Shortcutting**: Customer creates `/onlineOrders/{id}` with `status: 'completed'` and `stockDeducted: true`.
8. **Orphaned Subcollection Item**: Attacker creates `/onlineOrders/nonexistent_id/items/item1` without creating the parent order in the same batch.
9. **Immutable Timestamp Tampering**: Staff creates `/sales/{id}` with backdated `createdAt` instead of `request.time`.
10. **Terminal State Re-opening**: Cashier attempts to update a `fiados/{id}` whose existing `status` is `'paid'` back to `'pending'`.
11. **Value Poisoning on Update**: Staff updates `products/{id}` setting `price: "free"` or `stock: -50`.
12. **Wholesale Margin Scraping**: Customer attempts `get` or `list` on `/productCosts`.
