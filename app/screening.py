"""Assessment codes shared by the screening dashboards and student roster."""
import json

_CODES = {
    "N": "N", "NORMAL": "N",
    "O": "O", "OBSERVATION": "O",
    "R": "R", "REFERRED": "R", "REFERRAL": "R",
}


def assessment_code(raw):
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return ""
    if isinstance(raw, dict):
        for field in ("status", "assessment"):
            code = _CODES.get(str(raw.get(field) or "").strip().upper())
            if code:
                return code
    return ""


def summarize_screening(records):
    """Annotate the returned rows and count them from the same query snapshot."""
    totals = dict.fromkeys("NOR", 0)
    departments = {}
    students = set()
    for record in records:
        students.add(record["student_id"])
        code = assessment_code(record["json_data"])
        record["assessment_code"] = code
        if code:
            totals[code] += 1
            dept = record["category"] or "Other"
            departments.setdefault(dept, dict.fromkeys("NOR", 0))[code] += 1
    return {
        "screened": len(students),
        "normal": totals["N"],
        "observation": totals["O"],
        "referred": totals["R"],
        "dept_breakdown": departments,
        "records": records,
    }
