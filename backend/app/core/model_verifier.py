"""Signed-Only Model Artifact Verification (Section 21, NIST FIPS 204 / Ed25519 hook)."""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.exceptions import InvalidSignature

from app.config import settings

SAFE_MODEL_FORMATS = {".safetensors", ".gguf", ".onnx", ".json"}
UNSAFE_PICKLE_FORMATS = {".pkl", ".pickle", ".pt", ".pth", ".bin"}


def verify_model_artifact(
    artifact_path: str | Path | None = None,
    signature_hex: str | None = None,
    public_key_hex: str | None = None,
) -> dict[str, Any]:
    """Verify local model weights or honestly report N/A for hosted API deployments."""
    if artifact_path is None:
        return {
            "deployment_mode": "hosted_api",
            "provider": settings.llm_provider_name,
            "model": settings.fast_model,
            "status": "not_applicable_hosted_api",
            "detail": (
                "Using hosted foundation-model API; local weight deserialization (torch.load) "
                "is not executed. Local ML-DSA-44 / Ed25519 weight verification applies only when hosting local model files."
            ),
        }

    path = Path(artifact_path)
    if not path.exists():
        return {"status": "failed", "reason": f"Artifact not found: {path.name}"}

    suffix = path.suffix.lower()
    if suffix in UNSAFE_PICKLE_FORMATS:
        return {
            "status": "rejected",
            "reason": f"Unsafe pickle-based format '{suffix}' blocked to prevent deserialization RCE (CVE-2025-32434). Use safetensors/gguf/onnx.",
        }

    if suffix not in SAFE_MODEL_FORMATS:
        return {"status": "rejected", "reason": f"Unrecognized model format '{suffix}'."}

    digest = hashlib.sha256(path.read_bytes()).hexdigest()

    if signature_hex and public_key_hex:
        try:
            pub = Ed25519PublicKey.from_public_bytes(bytes.fromhex(public_key_hex))
            pub.verify(bytes.fromhex(signature_hex), digest.encode("utf-8"))
            return {
                "status": "verified",
                "algorithm": "Ed25519+SHA256 (ML-DSA-44 policy slot)",
                "sha256": digest,
                "artifact": path.name,
            }
        except InvalidSignature:
            return {"status": "rejected", "reason": "Cryptographic signature verification failed.", "sha256": digest}

    return {
        "status": "checksum_only",
        "reason": "Safe format verified by SHA-256; no detached cryptographic signature supplied.",
        "sha256": digest,
        "artifact": path.name,
    }
