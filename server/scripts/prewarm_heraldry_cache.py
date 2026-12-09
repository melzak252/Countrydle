"""Prewarm persisted powiat coat-of-arms previews and SVGs on the backend cache volume."""
from __future__ import annotations

import argparse
import time

from powiatdle.heraldry import (
    get_all_counties,
    get_daily_herb_preview,
    get_or_fetch_herb_svg,
    is_daily_herb_preview_cached,
    prewarm_daily_heraldry_assets,
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, default=30, help="Prewarm upcoming N UTC daily targets (default: 30)")
    parser.add_argument("--all", action="store_true", help="Prewarm all 380 counties")
    parser.add_argument("--delay", type=float, default=0.25, help="Delay between network fetches in seconds")
    parser.add_argument("--with-svg", action="store_true", help="Also warm full SVG + attribution cache")
    args = parser.parse_args()

    if not args.all:
        counts = prewarm_daily_heraldry_assets(
            days_ahead=max(0, args.days),
            include_svg=args.with_svg,
            delay_seconds=max(0.0, args.delay),
        )
        print(f"Prewarmed upcoming {args.days} days: {counts}", flush=True)
        return

    counties = get_all_counties()
    warmed = 0
    errors = 0
    for index, county in enumerate(counties, start=1):
        cid = county["id"]
        cname = county["name"]
        try:
            if not is_daily_herb_preview_cached(cid):
                get_daily_herb_preview(cid, cname)
                warmed += 1
                if args.delay > 0:
                    time.sleep(args.delay)
            if args.with_svg:
                get_or_fetch_herb_svg(cid, cname)
        except Exception as exc:
            errors += 1
            print(f"[{index}/{len(counties)}] Failed {cid} ({cname}): {exc}", flush=True)
    print(f"All-counties prewarm done: total={len(counties)} warmed={warmed} errors={errors}", flush=True)


if __name__ == "__main__":
    main()
