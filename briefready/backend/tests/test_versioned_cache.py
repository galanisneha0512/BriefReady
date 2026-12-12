"""Tests for version-specific cache isolation."""

from backend.app.services.plan_service import plan_key
from backend.app.services.conflict_service import conflict_key


def test_plan_key_is_deterministic():
    assert plan_key("brief1", "session1", 2) == (
        plan_key("brief1", "session1", 2)
    )


def test_plan_cache_changes_with_version():
    assert plan_key("brief1", "session1", 2) != (
        plan_key("brief1", "session1", 3)
    )


def test_plan_cache_isolates_sessions():
    assert plan_key("brief1", "session1", 2) != (
        plan_key("brief1", "session2", 2)
    )


def test_plan_cache_isolates_briefs():
    assert plan_key("brief1", "session1", 2) != (
        plan_key("brief2", "session1", 2)
    )


def test_conflict_key_is_deterministic():
    assert conflict_key("brief1", "session1", 2) == (
        conflict_key("brief1", "session1", 2)
    )


def test_conflict_cache_changes_with_version():
    assert conflict_key("brief1", "session1", 2) != (
        conflict_key("brief1", "session1", 3)
    )


def test_conflict_cache_isolates_sessions():
    assert conflict_key("brief1", "session1", 2) != (
        conflict_key("brief1", "session2", 2)
    )


def test_conflict_cache_isolates_briefs():
    assert conflict_key("brief1", "session1", 2) != (
        conflict_key("brief2", "session1", 2)
    )
