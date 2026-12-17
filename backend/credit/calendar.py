"""Festival dates that move shop sales across India. Extend this list each year."""
from datetime import date, timedelta

FESTIVALS = [date(*d) for d in [
    (2024, 3, 25), (2024, 4, 11), (2024, 8, 19), (2024, 10, 12), (2024, 11, 1),
    (2025, 3, 14), (2025, 3, 31), (2025, 8, 9), (2025, 10, 2), (2025, 10, 20),
    (2026, 3, 4), (2026, 3, 21), (2026, 8, 28), (2026, 10, 20), (2026, 11, 8),
    (2027, 3, 22), (2027, 3, 10), (2027, 8, 17), (2027, 10, 9), (2027, 10, 29),
]]
RUN_UP = {f - timedelta(days=n) for f in FESTIVALS for n in range(0, 8)}
AFTER = {f + timedelta(days=n) for f in FESTIVALS for n in range(1, 6)}
