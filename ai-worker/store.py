"""Data storage. THIS IS THE ONLY FILE THAT HOLDS DATA.

################################################################################
#                                                                              #
#   >>>>>>>>>>>>>>>>>>>>>>>  ADD THE DATABASE HERE  <<<<<<<<<<<<<<<<<<<<<<<    #
#                                                                              #
#   Everything below lives in Python memory and is LOST ON RESTART.            #
#   service.py talks to data only through the methods of MemoryStore, so to    #
#   connect a database: write e.g. PostgresStore / MongoStore with the SAME    #
#   method names and signatures, then change ONE line in main.py:              #
#                                                                              #
#       store = MemoryStore()      ->      store = PostgresStore(DATABASE_URL) #
#                                                                              #
#   Suggested tables                                                           #
#     keywords(id PK, word UNIQUE, category, severity 1..10,                   #
#              updated_at, updated_by)                                         #
#     reports (id PK, reporter_hash, transcript, original_transcript,          #
#              lat, lng, address, municipality, ward, embedding FLOAT[384],    #
#              category, severity, matched JSON, status, pending_processing,   #
#              group_id (indexed), previous_group_id, link,                    #
#              created_at, updated_at, history JSON)                           #
#     keyword_audit(at, action, before JSON, after JSON)                       #
#                                                                              #
#   Also move to the database / Redis: OTP codes and login sessions            #
#   (in service.py, marked "SESSION STORE").                                   #
#                                                                              #
#   Until then run exactly ONE uvicorn worker: each worker would otherwise     #
#   get its own separate copy of the data.                                     #
################################################################################
"""
import itertools
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

import config


@dataclass
class Report:
    id: str
    reporter_hash: str
    transcript: str
    original_transcript: str
    lat: float
    lng: float
    address: str
    municipality: str
    ward: str
    embedding: Optional[list[float]]
    category: str
    severity: int
    matched: list[dict]
    needs_review: bool
    status: str
    pending_processing: bool
    created_at: datetime
    updated_at: datetime
    group_id: str
    previous_group_id: Optional[str] = None  # set by officer merge/unmerge, used by undo
    link: str = "new"  # new | auto | citizen | officer_merged | officer_unmerged
    history: list[dict] = field(default_factory=list)


class MemoryStore:
    def __init__(self):
        self._reports: dict[str, Report] = {}
        self._keywords: dict[int, dict] = {}
        self._audit: list[dict] = []
        self._ids = itertools.count(1)
        self._seed_keywords()

    # ==========================================================================
    # URGENCY KEYWORDS  (the officer edits these in the dashboard)
    #
    # >>> DATABASE CONNECTION, END TO END <<<
    #   Browser:  Frontend/src/app/officer/page.tsx  (Keywords tab)
    #   Client:   Frontend/src/lib/officer-api.ts
    #   Proxy:    Frontend/src/app/api/proxy/[...path]/route.ts
    #   API:      main.py  GET/POST /officer/keywords, PUT/DELETE /officer/keywords/{id}
    #   Rules:    service.py  keyword methods (validation, re-scoring open reports)
    #   Storage:  THE FIVE METHODS BELOW. Only these need SQL / Mongo queries.
    #
    #   list_keywords   -> SELECT id, word, category, severity FROM keywords
    #   add_keyword     -> INSERT INTO keywords (...) VALUES (...) RETURNING *
    #   update_keyword  -> UPDATE keywords SET ... WHERE id = %s
    #   delete_keyword  -> DELETE FROM keywords WHERE id = %s
    #   add_audit       -> INSERT INTO keyword_audit (...)
    #
    #   First run: seed the table from data/categories.json (see below).
    #
    #   ----- YOUR DATABASE CODE -------------------------------------------------
    #
    #
    #
    #
    #
    #   --------------------------------------------------------------------------
    # ==========================================================================
    def _seed_keywords(self):
        with open(config.DATA_DIR / "categories.json", encoding="utf-8") as f:
            for category, spec in json.load(f).items():
                for word, severity in spec["keywords"].items():
                    self.add_keyword(word, category, severity)

    def list_keywords(self) -> list[dict]:
        return [dict(k) for k in self._keywords.values()]

    def add_keyword(self, word: str, category: str, severity: int) -> dict:
        key = next(self._ids)
        self._keywords[key] = {"id": key, "word": word, "category": category, "severity": severity}
        return dict(self._keywords[key])

    def update_keyword(self, key: int, word: str, category: str, severity: int) -> Optional[dict]:
        if key not in self._keywords:
            return None
        self._keywords[key] = {"id": key, "word": word, "category": category, "severity": severity}
        return dict(self._keywords[key])

    def delete_keyword(self, key: int) -> bool:
        return self._keywords.pop(key, None) is not None

    def add_audit(self, entry: dict) -> None:
        self._audit.append(entry)

    # ==========================================================================
    # REPORTS   >>> DATABASE: replace these four with queries <<<
    # ==========================================================================
    def add_report(self, report: Report) -> None:
        self._reports[report.id] = report

    def get_report(self, report_id: str) -> Optional[Report]:
        return self._reports.get(report_id)

    def list_reports(self) -> list[Report]:
        return list(self._reports.values())

    def save_report(self, report: Report) -> None:
        self._reports[report.id] = report
