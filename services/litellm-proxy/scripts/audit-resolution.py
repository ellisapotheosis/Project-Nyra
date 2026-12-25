#!/usr/bin/env python3
"""Check a wheel-only pip dry-run report without installing the proxy."""

import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

OSV_URL = "https://api.osv.dev/v1/querybatch"


def main():
    report = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    seen = set()
    queries = []
    for item in report["install"]:
        meta = item["metadata"]
        name = re.sub(r"[-_.]+", "-", meta["name"]).lower()
        origin = urlsplit(item["download_info"]["url"])
        if (
            origin.scheme != "https"
            or origin.netloc != "files.pythonhosted.org"
            or not origin.path.endswith(".whl")
            or name in seen
            or name in {"python-jose", "ecdsa"}
        ):
            raise SystemExit(
                "Unexpected source, duplicate or prohibited dependency: " + name
            )
        seen.add(name)
        queries.append(
            {"package": {"name": name, "ecosystem": "PyPI"}, "version": meta["version"]}
        )
    if not {"litellm", "litellm-proxy", "requests"} <= seen:
        raise SystemExit("Incomplete proxy dependency resolution")
    request = Request(
        OSV_URL,
        data=json.dumps({"queries": queries}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urlopen(request, timeout=45) as response:
        if response.geturl() != OSV_URL:
            raise SystemExit("Unexpected OSV response origin")
        results = json.load(response)["results"]
    if len(results) != len(queries) or any(not isinstance(r, dict) for r in results):
        raise SystemExit("Incomplete OSV response")
    findings = [
        (q["package"]["name"], q["version"], [v["id"] for v in r.get("vulns", [])])
        for q, r in zip(queries, results)
        if r.get("vulns")
    ]
    for finding in findings:
        print(*finding)
    print(f"Checked {len(queries)} resolved wheels; {len(findings)} advisory hits")
    return bool(findings)


if __name__ == "__main__":
    sys.exit(main())
