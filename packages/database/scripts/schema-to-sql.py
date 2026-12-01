#!/usr/bin/env python3
"""
Notfall-Generator: erzeugt initiale PostgreSQL-Migration aus schema.prisma
(nur das hier genutzte Subset), nach Prisma-Namenskonventionen.
Wird nur genutzt, wenn die Prisma-Schema-Engine nicht geladen werden kann.
Regulär: `pnpm db:migrate:dev` (prisma migrate dev).
"""
import re, sys

src = open(sys.argv[1]).read()
src = re.sub(r"//.*", "", src)
enums = {m.group(1): re.findall(r"^\s*(\w+)\s*$", m.group(2), re.M) for m in re.finditer(r"enum\s+(\w+)\s*\{([^}]*)\}", src)}
models = {m.group(1): m.group(2) for m in re.finditer(r"model\s+(\w+)\s*\{(.*?)\n\}", src, re.S)}
SCALAR = {"String": "TEXT", "Int": "INTEGER", "Boolean": "BOOLEAN", "DateTime": "TIMESTAMP(3)", "Json": "JSONB", "BigInt": "BIGINT", "Float": "DOUBLE PRECISION"}

out = []
for e, vals in enums.items():
    out.append(f'CREATE TYPE "{e}" AS ENUM (' + ", ".join(f"'{v}'" for v in vals) + ");\n")

idx, fks = [], []
for name, body in models.items():
    cols, pk = [], None
    for line in body.strip().splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("@@"):
            fields = re.search(r"\[([^\]]*)\]", line).group(1).replace(" ", "").split(",")
            q = ", ".join(f'"{f}"' for f in fields)
            if line.startswith("@@id"):
                pk = fields
            elif line.startswith("@@unique"):
                idx.append(f'CREATE UNIQUE INDEX "{name}_{"_".join(fields)}_key" ON "{name}"({q});')
            elif line.startswith("@@index"):
                idx.append(f'CREATE INDEX "{name}_{"_".join(fields)}_idx" ON "{name}"({q});')
            continue
        parts = line.split(None, 2)
        fname, ftype = parts[0], parts[1]
        attrs = parts[2] if len(parts) > 2 else ""
        base = ftype.rstrip("?[]")
        if base in models:
            rel = re.search(r"@relation\(fields:\s*\[(\w+)\],\s*references:\s*\[(\w+)\](?:,\s*onDelete:\s*(\w+))?", attrs)
            if rel:
                od = {"Cascade": "CASCADE", "SetNull": "SET NULL", None: "RESTRICT"}[rel.group(3)]
                fks.append(f'ALTER TABLE "{name}" ADD CONSTRAINT "{name}_{rel.group(1)}_fkey" FOREIGN KEY ("{rel.group(1)}") REFERENCES "{base}"("{rel.group(2)}") ON DELETE {od} ON UPDATE CASCADE;')
            continue
        sqlt = f'"{base}"' if base in enums else SCALAR[base]
        if ftype.endswith("[]"):
            sqlt += "[]"
        col = f'    "{fname}" {sqlt}'
        if not ftype.endswith("?"):
            col += " NOT NULL"
        d = re.search(r"@default\((.*?)\)(?:\s|$)", attrs + " ")
        if d:
            v = d.group(1)
            if v == "now()":
                col += " DEFAULT CURRENT_TIMESTAMP"
            elif v in ("cuid()", "uuid()"):
                pass
            elif v == "[]":
                col += " DEFAULT ARRAY[]::" + sqlt
            elif v.startswith('"'):
                lit = v.strip('"').replace("'", "''")
                col += f" DEFAULT '{lit}'" + ("::jsonb" if base == "Json" else "")
            elif base in enums:
                col += f" DEFAULT '{v}'"
            else:
                col += f" DEFAULT {v}"
        if "@id" in attrs.split():
            pk = [fname]
        if re.search(r"@unique\b", attrs):
            idx.append(f'CREATE UNIQUE INDEX "{name}_{fname}_key" ON "{name}"("{fname}");')
        cols.append(col)
    assert pk, name
    cols.append(f'    CONSTRAINT "{name}_pkey" PRIMARY KEY (' + ", ".join(f'"{p}"' for p in pk) + ")")
    out.append(f'CREATE TABLE "{name}" (\n' + ",\n".join(cols) + "\n);\n")

print("-- Initiale Migration (LiveryLab Community Bot)\n")
print("\n".join(out))
print("\n".join(idx))
print()
print("\n".join(fks))
