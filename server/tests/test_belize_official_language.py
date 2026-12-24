"""Regression tests for curated official-language corrections (Belize)."""

from __future__ import annotations

import pathlib
import shutil
import sqlite3

import pytest

from countrydle import local_answering
from countrydle.local_answering import execute_local_plan
from countrydle.template_compiler import compile_template_plan
from scripts.country_additions import fix_curated_official_languages, provision_country_additions

_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = _TEST_DIR.parent / "data" if (_TEST_DIR.parent / "data").exists() else _TEST_DIR.parents[1] / "data"
_SOURCE_DB = _DATA_DIR / "country_facts.sqlite"


@pytest.fixture
def provisioned_db(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> pathlib.Path:
    if not _SOURCE_DB.exists():
        pytest.skip("Countrydle local SQLite KB is missing")
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    db_path = data_dir / "country_facts.sqlite"
    shutil.copy2(_SOURCE_DB, db_path)
    provision_country_additions(data_dir)
    monkeypatch.setattr(local_answering, "DEFAULT_DB_PATH", db_path)
    return db_path


def test_belize_only_english_is_official_language(provisioned_db: pathlib.Path):
    with sqlite3.connect(provisioned_db) as conn:
        langs = {
            row[0]
            for row in conn.execute(
                """
                SELECT cl.language_name
                FROM country_languages cl
                JOIN countries c ON c.id = cl.country_id
                WHERE c.cca3 = 'BLZ'
                """
            )
        }
        assert langs == {"English"}
        # Idempotent re-run makes zero additional changes
        assert fix_curated_official_languages(conn) == 0

    spanish_plan, spanish_improved = compile_template_plan("Is Spanish an official language?")
    spanish_result = execute_local_plan(spanish_plan, "Belize", spanish_improved)
    assert spanish_result is not None
    assert spanish_result.answer is False
    assert "Spanish" in spanish_result.explanation
    assert "English" in spanish_result.explanation

    english_plan, english_improved = compile_template_plan("Is English an official language?")
    english_result = execute_local_plan(english_plan, "Belize", english_improved)
    assert english_result is not None
    assert english_result.answer is True
