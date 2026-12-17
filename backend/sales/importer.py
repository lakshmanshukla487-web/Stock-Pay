"""Reads a sales or settlement export (.csv or .xlsx) without knowing its exact layout.

Column names differ between exports, so columns are recognised by name. If that
fails the caller gets the header row back and the shopkeeper picks the columns.
"""
import csv
import hashlib
import io
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from config.errors import Problem

MAX_ROWS = 100_000
MAX_PAISE = 10_000_000_00  # ₹1 crore on one row is a misread column, not a sale

ALIASES = {
    "date": ["transaction date", "txn date", "transaction_date", "txn_date", "date", "order date", "payment date",
             "transaction time", "date time", "datetime", "created at", "settled date", "settlement date", "day"],
    "amount": ["transaction amount", "txn amount", "txn_amount", "amount", "total sales", "sales", "gross amount",
               "order amount", "total amount", "total", "collection", "net amount", "settled amount",
               "settlement amount"],
    "reference": ["transaction id", "txn id", "transaction_id", "txn_id", "utr", "rrn", "bank transaction id",
                  "reference id", "reference number", "order id", "order_id", "upi transaction id"],
    "payer": ["customer vpa", "payer vpa", "payer upi id", "customer upi id", "upi id", "vpa", "payer", "customer id",
              "customer name", "customer", "from", "paid by"],
    "status": ["status", "transaction status", "txn status", "payment status"],
    "type": ["transaction type", "txn type", "type"],
}
DATE_FORMATS = ["%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d-%m-%y", "%d/%m/%y", "%d %b %Y", "%d-%b-%Y", "%d-%b-%y",
                "%d %B %Y", "%d.%m.%Y", "%Y/%m/%d", "%Y%m%d", "%b %d, %Y", "%d %b, %Y"]
GOOD_STATUS = {"", "success", "successful", "completed", "captured", "settled", "txn_success", "paid", "credited"}


@dataclass
class Parsed:
    per_txn: bool
    rows_read: int = 0
    skipped: int = 0
    txns: list = field(default_factory=list)            # (reference, date, paise, payer)
    totals: dict = field(default_factory=dict)          # date -> [paise, count]
    first: date = None
    last: date = None


def _norm(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def _clean(value):
    return str(value if value is not None else "").strip().strip("'").strip()


def read_rows(name, raw):
    """Returns a list of rows, each a list of cells."""
    if raw[:4] == b"PK\x03\x04":
        from openpyxl import load_workbook
        try:
            book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            rows = []
            for i, row in enumerate(book.worksheets[0].iter_rows(values_only=True, max_col=60)):
                if i > MAX_ROWS:
                    raise Problem("file_rows", "This file has too many rows. Export a shorter period.", 400)
                rows.append(list(row))
            return rows
        except Problem:
            raise
        except Exception:
            raise Problem("file_unreadable", "This Excel file could not be opened. Export it again as CSV.", 400)
    if b"\x00" in raw[:2000] and raw[:2] not in (b"\xff\xfe", b"\xfe\xff"):
        raise Problem("file_type", "Upload a .csv or .xlsx file.", 400)
    for encoding in ("utf-16",) if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise Problem("file_unreadable", "This file could not be read. Export it again as CSV.", 400)
    sample = text[:5000]
    delimiter = max(",;\t|", key=sample.count)
    try:
        rows = []
        for i, row in enumerate(csv.reader(io.StringIO(text), delimiter=delimiter)):
            if i > MAX_ROWS:
                raise Problem("file_rows", "This file has too many rows. Export a shorter period.", 400)
            rows.append(row)
        return rows
    except csv.Error:
        raise Problem("file_unreadable", "This file could not be read. Export it again as CSV.", 400)


def _match_columns(header):
    names = [_norm(h) for h in header]
    found, used = {}, set()
    for key in ("date", "amount", "reference", "payer", "status", "type"):
        for alias in map(_norm, ALIASES[key]):
            hit = next((i for i, n in enumerate(names) if i not in used
                        and (n == alias or re.sub(r" (rs|inr|in rs|in inr)$", "", n) == alias)), None)
            if hit is not None:
                found[key] = hit
                used.add(hit)
                break
    return found


def find_header(rows):
    """Exports often start with a title block, so look through the first 25 rows."""
    best = (None, {})
    for i, row in enumerate(rows[:25]):
        cols = _match_columns(row)
        if "date" in cols and "amount" in cols:
            return i, cols
        if len(cols) > len(best[1]):
            best = (i, cols)
    if best[0] is None:
        best = (next((i for i, r in enumerate(rows[:25]) if sum(bool(_clean(c)) for c in r) >= 2), 0), {})
    return best


def parse_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = _clean(value)
    if not text:
        return None
    text = re.sub(r"[T ]\d{1,2}:\d{2}.*$", "", text).strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def parse_paise(value):
    text = re.sub(r"(?i)rs\.?|inr|₹|,|\s", "", _clean(value))
    negative = text.startswith("(") and text.endswith(")")
    text = text.strip("()")
    try:
        number = Decimal(text)
    except InvalidOperation:
        return None
    if not number.is_finite():
        return None
    paise = int((number * 100).to_integral_value())
    return -paise if negative else paise


def parse(name, raw, today, mapping=None):
    rows = [r for r in read_rows(name, raw) if any(_clean(c) for c in r)]
    if len(rows) < 2:
        raise Problem("file_empty", "This file has no sales in it.", 400)
    header_at, cols = find_header(rows)
    header = [_clean(c) for c in rows[header_at]]
    if mapping:
        if not all(isinstance(i, int) and 0 <= i < len(header) for i in mapping.values()):
            raise Problem("file_columns", "Pick the date and amount columns.", 400)
        cols = {**{k: v for k, v in cols.items() if v not in mapping.values()}, **mapping}
    if "date" not in cols or "amount" not in cols:
        raise Problem("file_columns", "Pick the date and amount columns.", 422, headers=header,
                      sample=[[_clean(c)[:40] for c in r[:len(header)]] for r in rows[header_at + 1:header_at + 4]])

    def cell(row, key):
        i = cols.get(key)
        return row[i] if i is not None and i < len(row) else None

    out = Parsed(per_txn="reference" in cols)
    seen = set()
    totals = defaultdict(lambda: [0, 0])
    earliest = today - timedelta(days=366 * 3)
    for row in rows[header_at + 1:]:
        out.rows_read += 1
        day, paise = parse_date(cell(row, "date")), parse_paise(cell(row, "amount"))
        if day is None or paise is None or not earliest <= day <= today or abs(paise) > MAX_PAISE:
            out.skipped += 1
            continue
        if _norm(cell(row, "status")).replace(" ", "_") not in GOOD_STATUS:
            out.skipped += 1
            continue
        kind = _norm(cell(row, "type"))
        if "refund" in kind or "chargeback" in kind:
            paise = -abs(paise)
        elif kind in {"payout", "settlement", "withdrawal", "debit"}:
            out.skipped += 1
            continue
        if out.per_txn:
            ref = _clean(cell(row, "reference"))[:80]
            if not ref or ref in seen:
                out.skipped += 1
                continue
            seen.add(ref)
            out.txns.append((ref, day, paise, _clean(cell(row, "payer")).lower()[:100]))
        else:
            totals[day][0] += paise
            totals[day][1] += 1
        out.first = min(out.first or day, day)
        out.last = max(out.last or day, day)
    if out.first is None:
        raise Problem("file_no_rows", "No sales could be read. Check the date and amount columns.", 400)
    out.totals = {d: [max(v[0], 0), v[1]] for d, v in totals.items()}
    return out


def digest(raw):
    return hashlib.sha256(raw).hexdigest()
