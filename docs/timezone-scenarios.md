# Timezone scenarios — what happens if you get it wrong

Plain-English companion to the timezone invariant in
[design-decisions.md](./design-decisions.md#3-timezone-policy). That doc says
_what_ the rule is. This one shows _what happens when you break it_, with real
numbers.

Every number below was produced by running the package's own engine.

---

## The one rule

> **Pass the timezone of the thing being booked — not the timezone of the
> person looking at the screen.**

```tsx
<DateTimeRangePicker timeZone={car.timeZone} … />   // ✅ 'America/Chicago'
<DateTimeRangePicker timeZone={viewerZone} … />     // ❌ whatever clock the user is on
```

If the car and the customer are always in the same place, both lines do the
same thing and none of this matters. The moment they aren't, the second line
starts booking the wrong times — silently.

---

## What the timezone actually does

Only two things. It never converts your data.

1. **Decides when a day starts and ends.** Your backend sends blocks as epoch
   numbers. A calendar is made of day boxes. "Is this number inside June 5?"
   has no answer until you say _June 5 where?_
2. **Decides how times are printed.** `9:00 AM` in whose clock?

It does **not** change which instants are blocked. Availability is computed on
instants and is identical in every zone. That is the invariant.

---

## The running example

- **The car** is in Dallas, Texas → `America/Chicago`
- **The car is booked** all day June 10 and June 11, Dallas time
- **Three customers** look at the same car:

| Customer | Their clock                   | Offset from Dallas |
| -------- | ----------------------------- | ------------------ |
| Priya    | `America/Chicago` (in Dallas) | same               |
| James    | `Europe/London`               | 6 hours ahead      |
| Rahul    | `Asia/Kolkata` (in India)     | 10.5 hours ahead   |

---

## Scenario 1 — Priya, in Dallas

She's in the same city as the car. Her clock and the car's clock are the same
string, `America/Chicago`.

**Passing the car's zone or her zone gives identical results.** Nothing to get
wrong.

> **This is why the bug is so dangerous.** If you develop and test in Dallas —
> or if your test users are all local — everything looks perfect. The bug is
> invisible to exactly the people most likely to find it.

---

## Scenario 2 — James in London books "9:00 AM"

He wants a normal morning pickup. He clicks the **9:00 AM** slot on June 5.

| What you pass     | What James sees | **What he actually booked**        |
| ----------------- | --------------- | ---------------------------------- |
| `car.timeZone` ✅ | 9:00 AM         | **Thu, Jun 5, 9:00 AM** at the car |
| his own zone ❌   | 9:00 AM         | **Thu, Jun 5, 3:00 AM** at the car |

He clicked "9:00 AM". He booked **3 o'clock in the morning**.

Nothing errored. The epoch is perfectly valid. The confirmation email says
"9:00 AM" if you print it in London time. He shows up at 9 AM Dallas time and
the booking has been sitting there for six hours — or the lockbox let someone
collect the car at 3 AM.

**This is the real damage.** Not a crash — a booking that doesn't mean what the
customer thought it meant.

---

## Scenario 3 — Rahul in India books "Thursday"

Same click, worse outcome. India is 10.5 hours ahead of Dallas, which is more
than the morning has hours.

| What you pass     | What Rahul sees     | **What he actually booked** |
| ----------------- | ------------------- | --------------------------- |
| `car.timeZone` ✅ | Thu, Jun 5, 9:00 AM | **Thu, Jun 5, 9:00 AM**     |
| his own zone ❌   | Thu, Jun 5, 9:00 AM | **Wed, Jun 4, 10:30 PM**    |

He picked **Thursday**. He booked **Wednesday night**.

The day is wrong, not just the hour. No validation catches it, because
`Wed 10:30 PM` is a genuinely free slot — it's just not the one he chose.

---

## Scenario 4 — the blocked days look different

The car is booked **all day June 10 and June 11**, Dallas time. That's one fact.
Here's what each customer's calendar shows:

| Whose clock   | Jun 9 | Jun 10      | Jun 11      | Jun 12    |
| ------------- | ----- | ----------- | ----------- | --------- |
| **Dallas** ✅ | free  | **BLOCKED** | **BLOCKED** | free      |
| London ❌     | free  | _partial_   | **BLOCKED** | _partial_ |
| India ❌      | free  | _partial_   | **BLOCKED** | _partial_ |

Dallas shows the truth: **two solid blocked days**.

London and India show the same booking **smeared across four days**, with June
10 and June 12 half-available. And technically that's _correct_ — the early
hours of London-June-10 really are Dallas-June-9 evening, when the car is free.
It's answering a question nobody asked: _"is any part of London's June 10
free?"_ instead of _"is the car free on June 10?"_

So James sees June 12 as partly unavailable when the car is free all day, and
June 10 as partly available when it's booked solid. Then he clicks the free
sliver and gets a 3 AM pickup (Scenario 2).

---

## Scenario 5 — daylight saving is real for Dallas

Dallas observes DST, so not every day has 24 hours. The engine gets this right;
naive `+24h` math does not.

| Date                        | Half-hour slots in the day |
| --------------------------- | -------------------------- |
| 2025-03-09 (spring forward) | **46**                     |
| 2025-06-05 (normal)         | 48                         |
| 2025-11-02 (fall back)      | **50**                     |

On March 9 in Dallas, **2:30 AM does not exist**. If you generated slots by
adding 30 minutes 48 times from midnight, you'd offer your customer a time that
isn't real, and the instant you stored would not be the one displayed.

This is why the zone must be an IANA **name** (`'America/Chicago'`), never a
fixed offset (`'-06:00'`). The name knows about March 9. The number doesn't.

---

## Scenario 6 — the London↔Dallas gap is not always 6 hours

This one catches people who "just subtract 6".

The US and the UK change their clocks on **different dates**. For about four
weeks a year, the gap is **5 hours, not 6**:

| Date           | London | Dallas | Gap                        |
| -------------- | ------ | ------ | -------------------------- |
| 2025-01-15     | +00:00 | −06:00 | 6h                         |
| **2025-03-09** | +00:00 | −05:00 | **5h** ← US sprang forward |
| **2025-03-20** | +00:00 | −05:00 | **5h**                     |
| 2025-03-30     | +01:00 | −05:00 | 6h ← UK caught up          |
| 2025-06-05     | +01:00 | −05:00 | 6h                         |
| **2025-10-26** | +00:00 | −05:00 | **5h** ← UK fell back      |
| 2025-11-02     | +00:00 | −06:00 | 6h ← US caught up          |

Two windows — roughly **March 9–30** and **October 26–November 2** — where any
hardcoded "+6" silently books everything an hour off.

Pass the IANA name and this handles itself. Store an offset and you own this
table forever.

---

## What does _not_ break

Worth being precise, because it's the reassuring half:

| Thing                                  | Affected by the zone?                     |
| -------------------------------------- | ----------------------------------------- |
| The stored epoch (`1749132000000`)     | **No** — one number, identical everywhere |
| Which instants are blocked             | **No** — computed on instants             |
| Whether the data is valid              | **No** — always a real instant            |
| Which **day box** a block lands in     | **Yes**                                   |
| What **time** is printed               | **Yes**                                   |
| **Which instant the customer selects** | **Yes** ← the expensive one               |

Your database never corrupts. That's exactly why this is hard to notice: every
row looks fine. The damage is that the number stored isn't the moment the
customer meant.

---

## How much does this affect you?

If most cars are in Dallas:

| Customer is…                              | Impact if you pass the viewer's zone                                       |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| In Dallas / anywhere in `America/Chicago` | **None.** Identical behaviour.                                             |
| In New York (1h)                          | Off by 1 hour. Days mostly look right. Easy to dismiss as a display quirk. |
| In London (6h)                            | Morning bookings become pre-dawn. Blocked days smear.                      |
| In India (10.5h)                          | **Wrong day.** Half-hour offsets make times look strange too.              |
| In Sydney (15h)                           | Wrong day, most of the time.                                               |

**Roughly: local customers 0% affected, everyone else 100% affected.**

And note the shape of that risk — the further away the customer, the worse it
gets, and the _less_ likely you are to be one of them. A Dallas-based team
testing in Dallas will never see this. Your London and India customers will,
and they'll report it as "the dates look weird", not "your timezone handling is
wrong".

---

## The fix

**1. Store the zone on the location**, derived once from the coordinates you
already have:

```js
import tzlookup from 'tz-lookup'
// note: the payload field is `lon`, not `lng`
const timeZone = tzlookup(coords.lat, coords.lon) // 'America/Chicago'
```

```json
"address": {
  "coordinates": { "lat": 32.7766642, "lon": -96.797 },
  "city": "Dallas",
  "timeZone": "America/Chicago"
}
```

Derive from **coordinates**, not from city/state/zip text — those are
unreliable (a payload can say `city: "Dallas"` next to an Austin zip; lat/lon
can't lie).

**2. Pass it to the picker:**

```tsx
<DateTimeRangePicker
  timeZone={vehicle.location.address.timeZone}
  blocks={blocks}
  value={value}
  onChange={setValue}
/>
```

**3. Store the value as a number:**

```sql
pickup_ms  BIGINT   -- 1749132000000
```

Not Postgres `timestamp` (without time zone) and not MySQL `DATETIME` — both
store a naive wall-clock and throw away _which_ 9:00 AM it was. Postgres
`timestamptz` is fine. `BIGINT` epoch ms is safest: it's what `onChange` gives
you, and nothing in the driver can reinterpret it.

**4. Re-validate on the server with the same zone:**

```ts
import { createAvailabilityEngine } from 'availability-datetime-picker/core'
const engine = createAvailabilityEngine(blocks, { timeZone: car.timeZone })
const verdict = engine.validateRange(pickupMs, returnMs)
```

Your server's own `TZ` is irrelevant — you pass the zone explicitly, so client
and server always agree.

**5. Print confirmations in the car's zone:**

> Pickup: **Thu, Jun 5, 9:00 AM CDT** _(7:30 PM your time)_

If the email says "7:30 PM" because you formatted in the customer's zone,
they'll arrive 10.5 hours late.

---

## The free part

Pass the car's zone and the picker handles the cross-zone customer for you.
`showZoneAbbreviation` defaults to `'auto'`: it compares the viewer's clock to
`timeZone` and only speaks up when they differ.

- **Priya in Dallas** — clocks match → no note. Clean UI.
- **James in London** — clocks differ → the picker automatically adds the zone
  abbreviation and a footer line: _"Times are in the resource's local time
  (CDT)"_.

You write nothing. It appears only for the person who needs it.

---

## Checklist

- [ ] `timeZone` column on the location, holding an IANA **name**
- [ ] Derived from `lat`/`lon`, once, on the backend when the address is saved
- [ ] Never an offset (`-06:00`) — DST makes it wrong twice a year
- [ ] Picker gets `car.timeZone`, never the viewer's zone
- [ ] Values stored as `BIGINT` epoch ms (or `timestamptz`) — never naive `timestamp`
- [ ] Server re-validates with the same `car.timeZone`
- [ ] Emails and confirmations printed in the car's zone
- [ ] Delivery locations carry their own zone (Texas has two — El Paso is
      Mountain, not Central)
