from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from medcore_api.clinical import ward_repository  # noqa: E402


@pytest.fixture(autouse=True)
def reset_ward_state() -> None:
    ward_repository.reset()
