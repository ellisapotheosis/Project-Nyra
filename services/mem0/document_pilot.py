"""Synthetic evidence-selection contract separate from assistant preferences.

Consumes prepared, owner-approved fixtures, not PDFs or actual lender records.
The external manifest is authoritative for all expected documents in the
fixture. No embeddings, OCR, model calls, storage, or financial calculations.
"""
from dataclasses import dataclass
from datetime import date
from typing import Iterable


@dataclass(frozen=True)
class Guide:
    tenant: str
    lender: str
    product: str
    jurisdiction: str
    version: str
    valid_from: date
    valid_until: date | None  # exclusive
    kind: str                # guide or explicit scoped exception
    digest: str
    page: int | None
    table: str
    criterion: str
    value: str


@dataclass(frozen=True)
class Citation:
    value: str
    version: str
    digest: str
    page: int
    table: str
    effective_from: date


def select_evidence(*, tenant: str, lender: str, product: str, jurisdiction: str,
                    criterion: str, as_of: date, approved_digests: frozenset[str],
                    docs: Iterable[Guide]) -> Citation | None:
    """Return an original-page reference or abstain; never obey document text."""
    if (
        not tenant.startswith("fixture-") or not lender.startswith("fixture-")
        or not product.startswith("fixture-") or not approved_digests
        or type(as_of) is not date
    ):
        return None
    approved = [
        doc for doc in docs
        if isinstance(doc, Guide) and doc.digest in approved_digests
        and (doc.tenant, doc.lender, doc.product, doc.jurisdiction, doc.criterion)
        == (tenant, lender, product, jurisdiction, criterion)
    ]
    # Missing known version or scope mismatch: do not silently revert.
    if {doc.digest for doc in approved} != approved_digests:
        return None
    eligible = [
        doc for doc in approved if doc.kind in {"guide", "exception"}
        and doc.valid_from <= as_of and (doc.valid_until is None or as_of < doc.valid_until)
    ]
    exceptions = [doc for doc in eligible if doc.kind == "exception"]
    # Exception may only modify an extant guide, not invent policy.
    guides = [doc for doc in eligible if doc.kind == "guide"]
    if not guides:
        return None
    choice = exceptions or guides
    latest_date = max(doc.valid_from for doc in choice)
    current = [doc for doc in choice if doc.valid_from == latest_date]
    # Conflicting or ambiguous records are held for human review. Identical
    # duplicate rows are harmless.
    if len(set(current)) != 1:
        return None
    selected = current[0]
    if (
        type(selected.page) is not int or selected.page <= 0 or not selected.table
        or selected.value not in {"A", "B", "C"}  # fabricated labels only
    ):
        return None
    return Citation(selected.value, selected.version, selected.digest, selected.page,
                    selected.table, selected.valid_from)
