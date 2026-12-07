"""Lightweight, zero-overhead non-English question detector for English-focused modes."""

from __future__ import annotations

import re

ENGLISH_PREFERRED_NOTICE = (
    "Tip: English works best here. Questions in other languages may occasionally be misinterpreted."
)

_NON_LATIN_SCRIPT_RE = re.compile(
    r"[\u0400-\u04FF\u0370-\u03FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]"
)
_POLISH_DIACRITIC_RE = re.compile(r"[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]")
_OTHER_NON_ENGLISH_MARKS_RE = re.compile(r"[¿¡ß]")
_POLISH_WORD_RE = re.compile(
    r"\b(?:"
    r"czy|jest|kraj|kraju|krajami|panstwo|państwo|graniczy|stolica|stolicą|stolicę|"
    r"lezy|leży|polkuli|półkuli|polkula|półkula|morze|morza|jezyk|język|jezykiem|językiem|"
    r"jezyczny|języczny|wyspa|wyspiarski|wyspiarskie|polnoc|północ|polnocna|północna|"
    r"poludnie|południe|poludniowa|południowa|wschod|wschód|zachod|zachód|"
    r"mowi|mówi|posiada|powyzej|powyżej|ponizej|poniżej|ameryka|ameryce|europa|europie|azja|azji|afryka|afryce|"
    r"rowniku|równiku|fladze|flaga|flagę|ludnosci|ludności|powierzchni|sasiaduje|sąsiaduje|"
    r"ten\s+stan|tego\s+stanu|w\s+tym\s+kraju|to\s+państwo|to\s+panstwo"
    r")\b",
    re.IGNORECASE,
)
_OTHER_LANG_PHRASE_RE = re.compile(
    r"\b(?:"
    r"es\s+un|es\s+una|est[aá]\s+en|tiene\s+costa|limita\s+con|habla\s+espa[nñ]ol|"
    r"est-ce\s+que|est\s+ce\s+que|se\s+trouve|ist\s+es|liegt\s+es|hat\s+es|grenzt\s+an|"
    r"fica\s+n[ao]|confina\s+con|si\s+trova"
    r")\b",
    re.IGNORECASE,
)


def is_non_english_question(raw: str | None) -> bool:
    """Return True when a player question is clearly written in a non-English language."""
    if not raw or not isinstance(raw, str):
        return False
    text = raw.strip()
    if len(text) < 3:
        return False
    if _NON_LATIN_SCRIPT_RE.search(text):
        return True
    if _POLISH_DIACRITIC_RE.search(text):
        return True
    if _OTHER_NON_ENGLISH_MARKS_RE.search(text):
        return True
    if _POLISH_WORD_RE.search(text):
        return True
    if _OTHER_LANG_PHRASE_RE.search(text):
        return True
    return False


def build_language_notice(raw: str | None) -> str | None:
    """Return a soft post-question tip when the question appears to be non-English."""
    if is_non_english_question(raw):
        return ENGLISH_PREFERRED_NOTICE
    return None
