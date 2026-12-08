from datetime import date, datetime, timezone
from xml.etree import ElementTree

import pytest
from sqlalchemy import create_engine

from app import dynamic_sitemap
from db.models.blog import DailyBlogPost
from db.models.country import Country


class SitemapSession:
    def __init__(self, connection):
        self.connection = connection

    async def execute(self, statement):
        return self.connection.execute(statement)


SUBSTANTIVE_MARKDOWN = (
    "Poland sits across the North European Plain between the Baltic Sea and the Carpathian and Sudetes mountains. "
    "Its hydrography is dominated by the Vistula and Oder river basins, and it shares international land borders with "
    "seven neighboring states: Germany, Czechia, Slovakia, Ukraine, Belarus, Lithuania, and Russia. "
    "In Countrydle deduction, testing European membership, Baltic coastal access, and a border check with Germany "
    "or Czechia partitions the candidate list quickly before confirming the capital Warsaw and population tier. "
    "This complete recap provides detailed geographic context, boundary checks, and community question statistics."
)


@pytest.mark.anyio
async def test_sitemap_excludes_private_routes_and_unfinished_daily_targets(monkeypatch):
    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 9, 26, 0, 0, tzinfo=timezone.utc)

    monkeypatch.setattr("app._publisher_datetime", FixedDatetime)
    engine = create_engine("sqlite:///:memory:")
    Country.__table__.create(engine)
    DailyBlogPost.__table__.create(engine)
    try:
        with engine.begin() as connection:
            connection.execute(Country.__table__.insert(), {
                "id": 1, "name": "Poland", "md_file": "poland.md",
            })
            connection.execute(DailyBlogPost.__table__.insert(), [
                {
                    "date": post_date, "slug": slug, "country_id": 1,
                    "title": "Daily recap", "subtitle": "Geography",
                    "summary": summary, "fun_facts": [],
                    "content_markdown": body,
                    "created_at": datetime(2026, 9, 25, 18, 0),
                    "updated_at": datetime(2026, 9, 25, 19, 0),
                    "reviewed_by_id": reviewer, "reviewed_at": datetime(2026, 9, 25, 20, 0) if reviewer else None,
                }
                for post_date, slug, reviewer, summary, body in [
                    (date(2026, 9, 22), "short-reviewed-recap", 1, "Country recap", "Too short."),
                    (date(2026, 9, 23), "fallback-reviewed-recap", 1, "Yesterday's Countrydle mystery country was Poland.", SUBSTANTIVE_MARKDOWN),
                    (date(2026, 9, 24), "unreviewed-recap", None, "Country recap", SUBSTANTIVE_MARKDOWN),
                    (date(2026, 9, 25), "daily-recap-rock&roll", 1, "Country recap", SUBSTANTIVE_MARKDOWN),
                    (date(2026, 9, 26), "current-recap", 1, "Country recap", SUBSTANTIVE_MARKDOWN),
                    (date(2026, 9, 27), "future-recap", 1, "Country recap", SUBSTANTIVE_MARKDOWN),
                ]
            ])
            response = await dynamic_sitemap(SitemapSession(connection))

        root = ElementTree.fromstring(response.body)
        namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        urls = root.findall("sm:url", namespace)
        locations = {node.find("sm:loc", namespace).text for node in urls}
        assert "https://countrydle.online/blog/daily-recap-rock&roll" in locations
        assert "https://countrydle.online/blog/unreviewed-recap" not in locations
        assert "https://countrydle.online/blog/short-reviewed-recap" not in locations
        assert "https://countrydle.online/blog/fallback-reviewed-recap" not in locations
        assert "https://countrydle.online/blog/current-recap" not in locations
        assert "https://countrydle.online/blog/future-recap" not in locations
        for guide_path in (
            "/guides",
            "/guides/optimal-binary-split-world-geography",
            "/guides/tricky-geography-edge-cases",
            "/guides/polish-powiat-heraldry-guide",
            "/guides/us-state-deduction-hydrology-and-borders",
            "/guides/vexillology-proportions-and-color-families",
            "/guides/deterministic-geography-verification",
        ):
            assert f"https://countrydle.online{guide_path}" in locations
        assert "https://countrydle.online/friends" not in locations
        assert not any(
            any(private_path in url for private_path in ("/admin", "/duel/", "/login", "/register", "/profile", "/setup-profile"))
            for url in locations
        )
        article_dates = {
            node.find("sm:loc", namespace).text: node.find("sm:lastmod", namespace).text
            for node in urls if node.find("sm:lastmod", namespace) is not None
        }
        assert article_dates == {
            "https://countrydle.online/blog/daily-recap-rock&roll": "2026-09-25T19:00:00+00:00",
        }
    finally:
        engine.dispose()
