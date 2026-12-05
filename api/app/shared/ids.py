import secrets
import string

ID_ALPHABET = string.ascii_lowercase + string.digits
ID_LENGTH = 6


def new_id(prefix: str) -> str:
    suffix = "".join(secrets.choice(ID_ALPHABET) for _ in range(ID_LENGTH))
    return f"{prefix}_{suffix}"
