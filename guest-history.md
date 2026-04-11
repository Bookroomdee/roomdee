## Description

Build the guest's booking history page at \`/[locale]/(guest)/account/bookings\`. This is a **UI-only scaffold** for SP2 — actual booking data won't exist until SP5 (Booking + Payments).

## Route to Create

- \`app/[locale]/(guest)/account/bookings/page.tsx\`

## Existing Infrastructure (SP1)

- **DB schema**: \`bookings\` table exists in \`src/shared/db/schema/booking.ts\` with all status enums
- **Booking statuses**: pending_approval, pending_payment, confirmed, checked_in, completed, cancelled, rejected (defined in \`src/shared/types/index.ts\`)
- **Guest layout**: \`app/[locale]/(guest)/layout.tsx\`
- **Drizzle ORM**: \`db\` client ready at \`src/shared/db/index.ts\`

## Implementation Notes

- Build the page component and server action for fetching bookings (query \`bookings\` table where guestId = current user, ordered by createdAt DESC)
- Paginated list — use offset/limit with existing \`pagination\` Zod validator
- Each booking card: property name, thumbnail, check-in/out dates, status badge (color-coded), total amount with currency
- Status badge component: reusable, maps status enum to color (e.g., confirmed=green, cancelled=red, pending\_\*=yellow)
- Empty state: friendly message + CTA to browse properties
- Link to \`/booking/[id]\` detail page (page itself built in SP5)
- Auth enforced by middleware (guest route)
- **Note**: This page will show empty state until SP5 populates bookings. That's expected.

## Acceptance Criteria

- [ ] Server action queries \`bookings\` table filtered by current user (RLS or server-side filter)
- [ ] Booking cards display property name, dates, status badge, amount
- [ ] Status badges color-coded per status enum
- [ ] Pagination works (even if no data yet)
- [ ] Empty state shown when no bookings
- [ ] Links point to \`/booking/[id]\` (page doesn't need to exist yet)
- [ ] Passes \`next build\` with no type errors

## Priority Change

Changed from **medium** to **low** — this page will be empty until SP5. Can be deferred if sprint capacity is tight.
