"""Hash functions used in LoL game files.

- fnv1a32: field names and values in .bin files, e.g. {3fb7af2c} = "HealingRatio".
- rst_hash: string table keys (lol.stringtable.json, version 5):
  xxh3_64(lowercased key) & (2^38 - 1), written as {xxxxxxxxxx}.
  Requires the `xxhash` package (pip install xxhash).
"""
import xxhash


def fnv1a32(s: str) -> str:
    h = 0x811C9DC5
    for c in s.lower().encode("utf-8"):
        h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def rst_hash(key: str, bits: int = 38) -> str:
    return "{%010x}" % (xxhash.xxh3_64_intdigest(key.lower().encode("utf-8")) & ((1 << bits) - 1))


class StringTable:
    """Looks up strings by key; supports both plain and hashed keys."""

    def __init__(self, entries: dict):
        self.e = entries

    def get(self, key):
        if not key:
            return None
        return self.e.get(key.lower()) or self.e.get(rst_hash(key))
