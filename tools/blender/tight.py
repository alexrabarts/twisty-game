# The traced cars' files without the padding a vertex carries: a position of three shorts takes six bytes, not eight, and
# a normal of three bytes takes three, not four. js/sceneassets.js copies every attribute out into an array of its own,
# so what the game draws is the same to the bit, from an eighth fewer bytes. (glTF asks for four-byte alignment: a
# strict validator complains, and the game's loader and Blender's importer do not mind.)
#
#   python3 tools/blender/tight.py assets/cars/<kind>.glb ...
import json
import struct
import sys

WIDTHS = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
SIZES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def tight(path):
    data = open(path, "rb").read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc, start = json.loads(data[20:20 + length]), 20 + length + 8
    if doc.get("images"):
        raise SystemExit(f"{path}: has pictures, which this does not move")
    views, fresh, body = doc["bufferViews"], [], bytearray()
    for accessor in doc["accessors"]:
        view, unit = views[accessor["bufferView"]], WIDTHS[accessor["componentType"]]
        row, count = unit * SIZES[accessor["type"]], accessor["count"]
        at, step = start + view.get("byteOffset", 0) + accessor.get("byteOffset", 0), view.get("byteStride") or row
        body += b"\0" * (-len(body) % unit)
        fresh.append({"buffer": 0, "byteOffset": len(body), "byteLength": row * count})
        for i in range(count):
            body += data[at + i * step:at + i * step + row]
        accessor["bufferView"] = len(fresh) - 1
        accessor.pop("byteOffset", None)
    body += b"\0" * (-len(body) % 4)
    doc["bufferViews"], doc["buffers"] = fresh, [{"byteLength": len(body)}]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(text) + 8 + len(body))
    out += struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(body), 0x004E4942) + bytes(body)
    with open(path, "wb") as file:
        file.write(out)
    return len(out)


if __name__ == "__main__":
    for name in sys.argv[1:]:
        print(name, tight(name))
