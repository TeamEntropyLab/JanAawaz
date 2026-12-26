"""Officer authentication: individual username/password with Argon2id hashing."""
import re
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError


# Argon2id parameters: conservative but reasonable for backend auth (not user-facing)
# t (time cost): 3 iterations
# m (memory cost): 64 MiB
# p (parallelism): 2 threads
_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2, hash_len=32, salt_len=16)


def normalize_username(full_name: str, number: int = 1) -> str:
    """Generate a normalized username from a full name and number.

    Format: <lowercase_name_with_underscores><number>
    Examples:
    - "Suyog Pandey" + 1 → "suyog_pandey1"
    - "Suyog  Pandey" + 2 → "suyog_pandey2"
    - "SUYOG PANDEY" + 1 → "suyog_pandey1"

    Args:
        full_name: The officer's full name (may include multiple spaces, punctuation).
        number: The sequence number for disambiguation (1, 2, 3, ...).

    Returns:
        A unique username string.
    """
    if not full_name or not isinstance(full_name, str):
        raise ValueError("Full name must be a non-empty string.")
    if number < 1:
        raise ValueError("Number must be >= 1.")

    # Normalize: lowercase, strip leading/trailing whitespace
    normalized = full_name.strip().lower()

    # Replace sequences of spaces, punctuation, and special chars with single underscores
    # Keep only alphanumeric and spaces, then collapse spaces to underscores
    normalized = re.sub(r'[^\w\s]', '', normalized, flags=re.UNICODE)
    normalized = re.sub(r'\s+', '_', normalized)
    normalized = re.sub(r'^_+|_+$', '', normalized)  # strip leading/trailing underscores

    if not normalized:
        raise ValueError("Full name contains no valid characters after normalization.")

    return f"{normalized}{number}"


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id.

    Args:
        password: The plaintext password to hash.

    Returns:
        The hashed password string (safe to store in the database).

    Raises:
        ValueError: If password is empty or not a string.
    """
    if not password or not isinstance(password, str):
        raise ValueError("Password must be a non-empty string.")

    try:
        return _hasher.hash(password)
    except Exception as exc:
        raise ValueError(f"Password hashing failed: {exc}") from exc


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored hash.

    Args:
        password: The plaintext password to verify.
        password_hash: The stored hash from the database.

    Returns:
        True if the password matches the hash, False otherwise.

    Raises:
        ValueError: If password_hash is invalid or missing.
    """
    if not password_hash or not isinstance(password_hash, str):
        raise ValueError("Password hash must be a non-empty string.")
    if not password or not isinstance(password, str):
        return False  # empty password never matches

    try:
        _hasher.verify(password_hash, password)
        return True
    except VerifyMismatchError:
        return False
    except (InvalidHashError, Exception) as exc:
        raise ValueError(f"Invalid password hash: {exc}") from exc
