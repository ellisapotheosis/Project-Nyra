from app.main import app


def test_legacy_routes_are_registered_without_startup():
    # Route metadata only, not evidence of authentication or actual operations.
    registered = {
        (route.path, method)
        for route in app.routes
        for method in (getattr(route, "methods", None) or ())
    }
    assert {
        ("/health", "GET"),
        ("/leads/process", "POST"),
        ("/compliance/check", "POST"),
        ("/audit/tool-call", "POST"),
    } <= registered
