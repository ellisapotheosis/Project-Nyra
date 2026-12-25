from app.main import app


def test_legacy_campaign_routes_are_registered_without_startup():
    # Route metadata only: do not open database connections or send messages.
    registered = {
        (route.path, method)
        for route in app.routes
        for method in (getattr(route, "methods", None) or ())
    }
    assert {
        ("/health", "GET"),
        ("/campaign/trigger", "POST"),
        ("/campaign/pause", "POST"),
        ("/campaign/resume", "POST"),
        ("/message/send", "POST"),
        ("/templates", "GET"),
    } <= registered
