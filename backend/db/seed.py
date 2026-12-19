"""Generate backend/db/seed.sql: synthetic demo data for Dukaan Saathi.

Deterministic (fixed RNG seed, uuid5 ids), so every run gives the same file.
Usage:  python3 -I backend/db/seed.py   ->  writes backend/db/seed.sql

Demo clock: the app treats DEMO_AS_OF as "today". It is 10 days before Diwali
(8 Nov 2026) so the hero story (Ramesh, Meerut) replays exactly. History runs
365 days up to and including DEMO_AS_OF.

All merchants, lenders and numbers are synthetic. Lenders are mock NBFCs.
"""
from __future__ import annotations

import hashlib
import json
import random
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

DEMO_AS_OF = date(2026, 10, 29)
HISTORY_DAYS = 365
RNG = random.Random(20261219)
NS = uuid.UUID("6f1c0a52-2b7e-4c1e-9a43-5d0b8f7e1d11")
GENESIS = "0" * 64


def mid(slug: str) -> uuid.UUID:
    return uuid.uuid5(NS, f"merchant:{slug}")


def oid(kind: str, key: str) -> uuid.UUID:
    return uuid.uuid5(NS, f"{kind}:{key}")


def rs(rupees: float) -> int:
    """Rupees -> paise."""
    return int(round(rupees * 100))


def q(v) -> str:
    """SQL literal."""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int,)):
        return str(v)
    if isinstance(v, (dict, list)):
        return q(canonical_json(v)) + "::jsonb"
    return "'" + str(v).replace("'", "''") + "'"


def canonical_json(v) -> str:
    return json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


# Festival calendar (approximate dates; re-check before the demo).
FESTIVALS = [
    (date(2025, 9, 22), "Navratri begins", 20),
    (date(2025, 10, 2), "Dussehra", 30),
    (date(2025, 10, 18), "Dhanteras", 40),
    (date(2025, 10, 20), "Diwali", 60),
    (date(2025, 10, 28), "Chhath", 15),
    (date(2025, 12, 25), "Christmas", 5),
    (date(2026, 1, 14), "Makar Sankranti", 10),
    (date(2026, 3, 4), "Holi", 35),
    (date(2026, 3, 20), "Eid al-Fitr", 20),
    (date(2026, 8, 28), "Raksha Bandhan", 25),
    (date(2026, 9, 4), "Janmashtami", 10),
    (date(2026, 10, 11), "Navratri begins", 20),
    (date(2026, 10, 20), "Dussehra", 30),
    (date(2026, 11, 6), "Dhanteras", 40),
    (date(2026, 11, 8), "Diwali", 60),
    (date(2026, 11, 15), "Chhath", 15),
]
BIG = {"Diwali", "Holi"}

# slug, name, category, city, vintage, opt_in, role, base ₹/day, festival sensitivity,
# avg ticket ₹, peak hour, weekly trend over the last 12 weeks (fraction per week)
MERCHANTS = [
    ("ramesh-kirana", "Ramesh Kirana", "kirana", "Meerut", 46, True,
     "HERO: seasonal Diwali gap, first-time borrower", 2200, 1.0, 140, 19, 0.0),
    ("sunita-medical", "Sunita Medical", "pharmacy", "Lucknow", 70, True,
     "SERVICING: existing ₹2 L loan at ₹500/day", 14000, 0.1, 260, 20, 0.0),
    ("raju-chai", "Raju Chai", "tea_stall", "Agra", 28, True,
     "INSIGHTS: small and steady, no gap", 1800, 0.3, 25, 8, 0.0),
    ("vinod-garments", "Vinod Garments", "apparel", "Kanpur", 58, True,
     "RISK GUARD: structural decline, no offer", 12000, 1.5, 650, 18, -0.035),
    ("asha-stores", "Asha Stores", "general_store", "Jaipur", 64, True,
     "STANDARD TICKET: ~₹2 L gap", 22000, 0.8, 320, 19, 0.0),
]

# Planned outflows, relative to DEMO_AS_OF: (day offset, kind, rupees, source).
# source says how Saathi knows about the payment:
#   voice          the merchant told the Soundbox ("you told me")
#   upi_autopay    a UPI AutoPay mandate created in the Paytm app
#   paytm_payouts  a recurring supplier payout from Paytm for Business (pattern-detected)
#   paytm_bills    a recurring bill paid through Paytm (electricity, rent, ...)
#   aa_bank        a standing instruction / NACH debit seen in the bank statement via Account Aggregator (with consent)
# Ramesh's ₹62,000 is split by source on the same day, so his 14-day gap is unchanged.
OUTFLOWS = {
    "ramesh-kirana": [(4, "festival_stock", 48000, "voice"), (4, "supplier", 11000, "paytm_payouts"),
                      (4, "other", 3000, "upi_autopay")],
    "sunita-medical": [(3, "rent", 35000, "aa_bank"), (7, "supplier", 80000, "paytm_payouts")],
    "raju-chai": [(3, "rent", 6000, "voice"), (6, "supplier", 4500, "paytm_payouts"),
                  (13, "supplier", 4500, "paytm_payouts")],
    "vinod-garments": [(3, "rent", 45000, "paytm_bills"), (5, "supplier", 120000, "voice")],
    "asha-stores": [(3, "rent", 60000, "upi_autopay"), (3, "salary", 28000, "voice"),
                    (4, "supplier", 445000, "aa_bank")],
}

LENDERS = [
    # id, name, nominal rate bps, fee bps, cooling-off days, grievance, kind, turnaround days, documents needed.
    # Archetypes priced from public 2025-26 ranges (docs/MARKET_RESEARCH.md): fintech NBFC 18-36% + 2-6% fee,
    # NBFC-MFI ~21.7% weighted average, Mudra via a bank ~9-13% and no fee but the most paperwork.
    ("lender_a", "Lender A (mock fintech NBFC)", 2400, 200, 3, "grievance@lender-a.example · 1800-000-0001",
     "FINTECH_NBFC", 1, ["KYC", "INCOME"]),
    ("lender_b", "Lender B (mock NBFC-MFI)", 2170, 100, 3, "grievance@lender-b.example · 1800-000-0002",
     "NBFC_MFI", 3, ["KYC", "BUSINESS", "INCOME"]),
    ("lender_c", "Lender C (mock bank · Mudra Shishu)", 1150, 0, 5, "grievance@lender-c.example · 1800-000-0003",
     "BANK_MUDRA", 10, ["KYC", "BUSINESS", "INCOME", "PHOTO"]),
]


def festival_multiplier(d: date, sens: float) -> float:
    m = 1.0
    for f, name, up in FESTIVALS:
        lead = (f - d).days
        if 1 <= lead <= 7:
            m += (up / 100) * sens * (8 - lead) / 7
        elif lead == 0:
            m -= 0.3 * min(sens, 1.0)
        elif name in BIG and -3 <= lead <= -1:
            m -= 0.15 * min(sens, 1.0)
    return max(m, 0.2)


def daily_rows(slug, base, sens, ticket, peak, trend):
    start = DEMO_AS_OF - timedelta(days=HISTORY_DAYS - 1)
    rows = []
    for i in range(HISTORY_DAYS):
        d = start + timedelta(days=i)
        weeks_left = (DEMO_AS_OF - d).days / 7
        level = base * (1 + trend) ** max(0.0, 12 - weeks_left) if trend else base
        wk = 1.15 if d.weekday() >= 5 else 1.0
        if slug == "raju-chai" and d.weekday() == 6:
            wk = 0.85  # office crowd away on Sunday
        amt = level * wk * festival_multiplier(d, sens) * RNG.uniform(0.92, 1.08)
        txns = max(1, round(amt / ticket * RNG.uniform(0.9, 1.1)))
        ph = min(23, max(6, peak + RNG.choice([-1, 0, 0, 0, 1])))
        rows.append((d, rs(round(amt)), txns, ph))
    return rows


def consent_chain(merchant_id: uuid.UUID, session: uuid.UUID, start: datetime, events):
    prev, out = GENESIS, []
    for seq, (offset_s, etype, payload) in enumerate(events, start=1):
        ts = (start + timedelta(seconds=offset_s)).strftime("%Y-%m-%dT%H:%M:%SZ")
        h = hashlib.sha256(
            f"{prev}|{seq}|{etype}|{canonical_json(payload)}|{ts}".encode()
        ).hexdigest()
        out.append((oid("consent", f"{merchant_id}:{seq}"), merchant_id, seq, etype,
                    payload, session, prev, h, ts))
        prev = h
    return out


def main() -> None:
    sql: list[str] = [
        "-- GENERATED by backend/db/seed.py. Do not edit by hand.",
        "BEGIN;",
        "DO $$ BEGIN IF EXISTS (SELECT 1 FROM merchants) THEN "
        "RAISE EXCEPTION 'already seeded: recreate the database to reseed'; END IF; END $$;",
    ]

    settings = {
        "demo_as_of": DEMO_AS_OF.isoformat(),
        "ranking_rule": "Sorted by total cost to you (interest + fees), lowest first. "
                        "Ties: lower APR, then lender id. No lender pays for placement.",
        "consent_hash_spec": "sha256(prev_hash|seq|type|canonical_json(payload)|ts as YYYY-MM-DDTHH:MM:SSZ); "
                             "canonical_json = sorted keys, separators (',',':'), UTF-8; genesis prev_hash = 64 zeros",
        "sizing": {"gap_buffer": 1.10, "round_to_paise": 500000, "max_daily_share": 0.18,
                   "min_amount_paise": 1000000, "tenor_days": [60, 365]},
    }
    sql.append("INSERT INTO app_settings (key, value) VALUES")
    sql.append(",\n".join(f"  ({q(k)}, {q(v if isinstance(v, (dict, list)) else {'v': v})})"
                          for k, v in settings.items()) + ";")

    sql.append("INSERT INTO festivals (day, name, region, uplift_pct) VALUES")
    sql.append(",\n".join(f"  ({q(d.isoformat())}, {q(n)}, 'IN', {u})" for d, n, u in FESTIVALS) + ";")

    sql.append("INSERT INTO lenders (id, name, apr_bps, fee_bps, cooling_off_days, grievance, kind, tat_days, docs) VALUES")
    sql.append(",\n".join(f"  ({q(a)}, {q(b)}, {c}, {d}, {e}, {q(f)}, {q(g)}, {h}, {q(json.dumps(i))})"
                          for a, b, c, d, e, f, g, h, i in LENDERS) + ";")

    created = "2026-01-15T10:00:00Z"
    sql.append("INSERT INTO merchants (id, slug, display_name, category, city, lang, vintage_months, "
               "credit_alert_opt_in, demo_role, created_at) VALUES")
    sql.append(",\n".join(
        f"  ({q(str(mid(s)))}, {q(s)}, {q(n)}, {q(c)}, {q(city)}, 'hi', {v}, {q(o)}, {q(r)}, {q(created)})"
        for s, n, c, city, v, o, r, *_ in MERCHANTS) + ";")

    total_txn_rows = 0
    for s, _n, _c, _city, _v, _o, _r, base, sens, ticket, peak, trend in MERCHANTS:
        rows = daily_rows(s, base, sens, ticket, peak, trend)
        total_txn_rows += len(rows)
        sql.append("INSERT INTO daily_txns (merchant_id, day, inflow_paise, txn_count, peak_hour) VALUES")
        sql.append(",\n".join(f"  ({q(str(mid(s)))}, {q(d.isoformat())}, {a}, {t}, {p})"
                              for d, a, t, p in rows) + ";")

    sql.append("INSERT INTO outflow_plans (id, merchant_id, day, kind, amount_paise, source) VALUES")
    sql.append(",\n".join(
        f"  ({q(str(oid('outflow', f'{s}:{i}')))}, {q(str(mid(s)))}, "
        f"{q((DEMO_AS_OF + timedelta(days=off)).isoformat())}, {q(k)}, {rs(amt)}, {q(src)})"
        for s, items in OUTFLOWS.items() for i, (off, k, amt, src) in enumerate(items)) + ";")

    # Sunita's existing loan: ₹2 L from Lender A, ₹500/day for 540 days, booked 31 May 2026.
    sun = mid("sunita-medical")
    os_id, of_id, loan_id = oid("offer_set", "sunita-2026-05"), oid("offer", "sunita-2026-05:1"), oid("loan", "sunita-2026-05")
    principal, daily, tenor, fee = rs(200000), rs(500), 540, rs(4000)
    total_repay = daily * tenor
    total_cost = total_repay - principal + fee
    first = date(2026, 6, 1)
    paid_days = (DEMO_AS_OF - first).days + 1
    sql.append(f"INSERT INTO offer_sets (id, merchant_id, ranking_rule, created_at, expires_at) VALUES "
               f"({q(str(os_id))}, {q(str(sun))}, {q(settings['ranking_rule'])}, '2026-05-31T09:00:00Z', '2026-06-03T09:00:00Z');")
    sql.append("INSERT INTO offers (id, offer_set_id, lender_id, amount_paise, apr_bps, tenor_days, daily_paise, "
               "fee_paise, total_cost_paise, rank) VALUES "
               f"({q(str(of_id))}, {q(str(os_id))}, 'lender_a', {principal}, 2100, {tenor}, {daily}, {fee}, {total_cost}, 1);")
    sql.append("INSERT INTO loans (id, offer_id, merchant_id, booking_ref, status, outstanding_paise, "
               "cooling_off_until, idempotency_key, booked_at) VALUES "
               f"({q(str(loan_id))}, {q(str(of_id))}, {q(str(sun))}, 'LA-DEMO-000417', 'ACTIVE', "
               f"{total_repay - daily * paid_days}, '2026-06-03', 'seed-sunita-2026-05', '2026-05-31T09:12:30Z');")
    sql.append("INSERT INTO loan_deductions (loan_id, day, amount_paise) VALUES")
    sql.append(",\n".join(f"  ({q(str(loan_id))}, {q((first + timedelta(days=i)).isoformat())}, {daily})"
                          for i in range(paid_days)) + ";")

    session = oid("session", "sunita-2026-05")
    chain = consent_chain(sun, session, datetime(2026, 5, 31, 9, 10, 0, tzinfo=timezone.utc), [
        (0, "AI_DISCLOSED", {"lang": "hi", "text_id": "disclosure.v1"}),
        (35, "KFS_PLAYED", {"offer_id": str(of_id), "template_version": "kfs-hi.v1", "segments": 9}),
        (80, "READBACK_CONFIRMED", {"amount_paise": principal, "daily_paise": daily, "tenor_days": tenor}),
        (95, "CONSENT_GIVEN", {"jev_noul": 0.96, "tap": True}),
        (130, "OTP_VERIFIED", {"channel": "sms"}),
        (150, "LOAN_BOOKED", {"booking_ref": "LA-DEMO-000417", "lender_id": "lender_a"}),
    ])
    sql.append("INSERT INTO consent_events (id, merchant_id, seq, type, payload, session_id, prev_hash, hash, ts) VALUES")
    sql.append(",\n".join(f"  ({q(str(i))}, {q(str(m))}, {s}, {q(t)}, {q(p)}, {q(str(se))}, {q(pv)}, {q(h)}, {q(ts)})"
                          for i, m, s, t, p, se, pv, h, ts in chain) + ";")

    sql.append("COMMIT;")
    out = Path(__file__).with_name("seed.sql")
    out.write_text("\n".join(sql) + "\n", encoding="utf-8")
    print(f"wrote {out} · merchants={len(MERCHANTS)} daily_txns={total_txn_rows} "
          f"outflows={sum(len(v) for v in OUTFLOWS.values())} deductions={paid_days} consent_events={len(chain)}")


if __name__ == "__main__":
    main()
