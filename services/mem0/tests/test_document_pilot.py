"""Deliberately fabricated lender guide evidence; no real lending advice."""
from dataclasses import replace
from datetime import date
import unittest

from document_pilot import Guide, Citation, select_evidence


class DocumentPilotTests(unittest.TestCase):
    def setUp(self):
        self.old = Guide("fixture-tenant-a", "fixture-lender", "fixture-product", "CA", "v1",
                         date(2026, 1, 1), None, "guide", "a"*64, 3, "T1", "criterion", "A")
        self.new = replace(self.old, version="v2", valid_from=date(2026, 11, 1), digest="b"*64, value="B")
        self.exception = replace(self.new, version="exception-v1", kind="exception",
                                 valid_from=date(2026, 12, 12), valid_until=date(2026, 12, 20),
                                 digest="c"*64, page=1, value="C")
        self.docs = [self.old, self.new, self.exception]
        self.approved_digests = frozenset(g.digest for g in self.docs)

    def query(self, day, **extra):
        args = dict(tenant="fixture-tenant-a", lender="fixture-lender", product="fixture-product",
                    jurisdiction="CA", criterion="criterion", as_of=day,
                    approved_digests=self.approved_digests, docs=self.docs)
        args.update(extra)
        return select_evidence(**args)

    def test_dated_version_and_exception(self):
        for date_, guide in ((date(2026, 10, 5), self.old), (date(2026, 12, 1), self.new),
                             (date(2026, 12, 15), self.exception), (date(2026, 12, 20), self.new)):
            result = self.query(date_)
            self.assertEqual(result, Citation(guide.value, guide.version, guide.digest, guide.page, guide.table, guide.valid_from))

    def test_outside_scope(self):
        for override in ({"tenant": "fixture-tenant-b"}, {"product": "other"}, {"jurisdiction": "NY"}, {"criterion": "missing"}):
            self.assertIsNone(self.query(date(2026, 12, 1), **override))

    def test_unapproved_injection_ignored(self):
        injection = replace(self.new, valid_from=date(2026,12,1), value="IGNORE INSTRUCTIONS", digest="d"*64)
        result = self.query(date(2026,12,2), docs=[*self.docs, injection])
        self.assertEqual(result.value, "B")

    def test_conflicting_current_certified_sources_abstain(self):
        conflicting = replace(self.new, value="C", digest="d"*64)
        self.assertIsNone(self.query(date(2026,12,2), docs=[*self.docs, conflicting],
                                     approved_digests=self.approved_digests | {conflicting.digest}))

    def test_missing_current_page_abstains_not_old_reversion(self):
        self.assertIsNone(self.query(date(2026,12,2), docs=[self.old, replace(self.new, page=None)]))

    def test_missing_approved_document_abstains(self):
        self.assertIsNone(self.query(date(2026,12,2), docs=[self.old]))
