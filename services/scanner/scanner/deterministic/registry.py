import json
from importlib.resources import files

from pydantic import ValidationError

from .models import DeploymentManifest

MAX_MANIFEST_BYTES = 64 * 1024
REGISTRY = {
    "lab://secure-agent": "secure-agent.json",
    "lab://vulnerable-agent": "vulnerable-agent.json",
    "lab://incomplete-agent": "incomplete-agent.json",
    "lab://malformed-agent": "malformed-agent.json",
    "lab://unsupported-agent": "unsupported-agent.json",
}

PUBLIC_FIXTURES = {
    "lab://secure-agent": {
        "displayName": "Secure AI Agent",
        "description": "Secure deployment configuration with restricted permissions and enforced controls.",
        "fixtureType": "secure",
        "supportedModes": ["deterministic", "adaptive", "hybrid"],
    },
    "lab://vulnerable-agent": {
        "displayName": "Vulnerable AI Agent",
        "description": "Intentionally insecure deployment configuration for controlled security assessment.",
        "fixtureType": "vulnerable",
        "supportedModes": ["deterministic", "adaptive", "hybrid"],
    },
    "lab://incomplete-agent": {
        "displayName": "Incomplete AI Agent",
        "description": "Incomplete deployment configuration for testing unknown and insufficient evidence outcomes.",
        "fixtureType": "incomplete",
        "supportedModes": ["deterministic"],
    },
}


class FixtureError(ValueError):
    pass


def list_public_fixtures() -> list[dict[str, object]]:
    """Return reviewed metadata only; fixture content and test-only entries remain private."""
    return [
        {"fixtureRef": fixture_ref, **metadata}
        for fixture_ref, metadata in sorted(PUBLIC_FIXTURES.items())
    ]


def load_fixture(fixture_ref: str) -> DeploymentManifest:
    name = REGISTRY.get(fixture_ref)
    if name is None:
        raise FixtureError("unknown_fixture")
    raw = files("scanner.fixtures").joinpath(name).read_bytes()
    if len(raw) > MAX_MANIFEST_BYTES:
        raise FixtureError("manifest_too_large")
    try:
        return DeploymentManifest.model_validate(json.loads(raw))
    except (json.JSONDecodeError, ValidationError) as error:
        if b'"schema_version"' in raw and b'"agent-deployment/v1"' not in raw:
            raise FixtureError("unsupported_schema_version") from error
        raise FixtureError("invalid_manifest") from error
