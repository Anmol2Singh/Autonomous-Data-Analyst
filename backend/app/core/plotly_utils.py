"""Utilities for normalizing Plotly 6/7 binary-encoded (bdata) chart JSON arrays."""

from __future__ import annotations

import base64
from typing import Any

import numpy as np


def decode_plotly_value(val: Any) -> Any:
    """Recursively decode Plotly's {'dtype': ..., 'bdata': ...} binary arrays into Python lists."""
    if isinstance(val, dict):
        if "bdata" in val and "dtype" in val and len(val) <= 3:
            try:
                raw = base64.b64decode(val["bdata"])
                dt = np.dtype(val["dtype"])
                arr = np.frombuffer(raw, dtype=dt)
                shape = val.get("shape")
                if shape:
                    dims = [int(s.strip()) for s in str(shape).split(",")]
                    arr = arr.reshape(dims)
                return arr.tolist()
            except Exception:
                return val
        return {k: decode_plotly_value(v) for k, v in val.items()}
    if isinstance(val, list):
        return [decode_plotly_value(item) for item in val]
    return val
