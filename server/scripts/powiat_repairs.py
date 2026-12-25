"""Idempotent startup repairs for powiat_facts.sqlite historical region/partition bugs.

Fixes Polish stem-matching bugs from enrich_powiat_facts.py where specific cities or
counties missed their intended historical region/partition assignments (e.g.
'olsztyn' missing 'Powiat olsztyński', 'kartuz' missing 'Powiat kartuski',
'cieszyn' missing 'Powiat cieszyński', 'suwal' missing 'Suwałki', etc.).
"""

from __future__ import annotations

import logging
import sqlite3
from pathlib import Path

logger = logging.getLogger(__name__)

# powiat_name -> (regions_to_add, regions_to_remove, partitions_to_add, partitions_to_remove)
POWIAT_HISTORICAL_REPAIRS: dict[str, tuple[tuple[str, ...], tuple[str, ...], tuple[str, ...], tuple[str, ...]]] = {
    "Powiat olsztyński": (("Warmia",), ("Mazury",), (), ()),
    "Powiat kartuski": (("Kaszuby",), (), (), ()),
    "Powiat cieszyński": (
        ("Śląsk Cieszyński", "Małopolska", "Galicja", "Beskidy"),
        (),
        ("Zabór austriacki", "Galicja"),
        ("Zabór pruski", "Ziemie Odzyskane"),
    ),
    "Powiat wąbrzeski": (("Ziemia chełmińska",), (), (), ()),
    "Zielona Góra": (("Dolny Śląsk", "Śląsk"), (), (), ()),
    "Suwałki": (("Suwalszczyzna",), (), (), ()),
    "Nowy Sącz": (("Beskidy", "Karpaty"), (), (), ()),
    "Krosno": (("Beskidy", "Karpaty"), (), (), ()),
}


def repair_powiat_historical_facts(data_dir: Path | str) -> int:
    """Apply idempotent historical region/partition fixes to powiat_facts.sqlite."""
    db_path = Path(data_dir) / "powiat_facts.sqlite"
    if not db_path.is_file():
        logger.warning("powiat_facts.sqlite not found at %s; skipping historical repairs", db_path)
        return 0

    changes = 0
    with sqlite3.connect(db_path) as conn:
        for powiat_name, (add_regs, rem_regs, add_parts, rem_parts) in POWIAT_HISTORICAL_REPAIRS.items():
            row = conn.execute("SELECT id FROM powiats WHERE name = ?", (powiat_name,)).fetchone()
            if row is None:
                continue
            pid = row[0]

            for reg in rem_regs:
                cur = conn.execute(
                    "DELETE FROM powiat_historical_regions WHERE powiat_id = ? AND region_name = ?",
                    (pid, reg),
                )
                changes += cur.rowcount
                conn.execute(
                    "DELETE FROM powiat_landform_regions WHERE powiat_id = ? AND region_name = ?",
                    (pid, reg),
                )

            for reg in add_regs:
                cur = conn.execute(
                    "INSERT OR IGNORE INTO powiat_historical_regions (powiat_id, region_name) VALUES (?, ?)",
                    (pid, reg),
                )
                changes += cur.rowcount
                conn.execute(
                    "INSERT OR IGNORE INTO powiat_landform_regions (powiat_id, region_name) VALUES (?, ?)",
                    (pid, reg),
                )

            for part in rem_parts:
                cur = conn.execute(
                    "DELETE FROM powiat_historical_partitions WHERE powiat_id = ? AND partition_name = ?",
                    (pid, part),
                )
                changes += cur.rowcount

            for part in add_parts:
                cur = conn.execute(
                    "INSERT OR IGNORE INTO powiat_historical_partitions (powiat_id, partition_name) VALUES (?, ?)",
                    (pid, part),
                )
                changes += cur.rowcount

        if changes:
            conn.commit()
            logger.info("Applied %d powiat historical region/partition repair(s) to %s", changes, db_path)
    return changes
