#!/usr/bin/env python3
"""Rehearsal: two leaks of my own, planted in the SCRATCH copy only (never the product), for the refusal gate to find.
  41-plant.py SCRATCH field   a refusal about a child of another class carries that child's internal number in a field
  41-plant.py SCRATCH etag    a child's settings fingerprint begins with the child's internal number (16 signs, looks random)
"""
import sys
root, what = sys.argv[1], sys.argv[2]
def swap(path, old, new):
    f = f"{root}/{path}"; s = open(f).read(); assert old in s, old; open(f, "w").write(s.replace(old, new, 1))
if what == "field":
    swap("server/src/Core/Guard.php", "        return $student ?? throw ApiError::of('not_found');",
         "        if ($student === null) {\n            $other = $this->db->one('SELECT id FROM users WHERE public_id = ?', [$sid]);\n"
         "            throw ApiError::of('not_found', null, $other ? ['student' => (string) $other['id']] : []);\n        }\n        return $student;")
if what == "etag":
    swap("server/src/Settings/ConfigCall.php", "$tag = ['ETag' => \"\\\"{$config['version']}\\\"\"];",
         "$tag = ['ETag' => '\"' . $call->caller->userId . substr($config['version'], 0, 9) . '\"'];")
