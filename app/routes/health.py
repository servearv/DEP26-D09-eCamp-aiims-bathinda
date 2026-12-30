import logging
import json
from datetime import datetime
import psycopg2
import psycopg2.extras
from flask import Blueprint, request, jsonify, current_app, session

from app.db import get_db_conn
from app.helpers import rows_to_list
from app.services.audit import log_audit
from app.helpers import login_required

logger = logging.getLogger('aiims.health')
bp = Blueprint('health', __name__)


def _notify_exam(student_id, event_id, category, doctor_id):
    socketio = current_app.extensions.get("socketio")
    if socketio:
        try:
            socketio.emit("exam_saved", {
                "student_id": student_id, "event_id": event_id,
                "category": category, "doctor_id": doctor_id,
            })
        except Exception:
            # A notification failure must not cause a committed exam to be replayed.
            logger.exception("Could not notify screening dashboards")


@bp.route("/api/health-records", methods=["POST"])
@login_required
def api_create_health_record():
    data = request.get_json(force=True)
    student_id = data.get("student_id")
    event_id = data.get("event_id", data.get("camp_id", 1))
    doctor_id = session["user"]["username"]
    category = data.get("category")
    if not isinstance(category, str) or not category.strip():
        return jsonify({"success": False, "message": "Category required"}), 400
    json_data = data.get("json_data")
    if isinstance(json_data, dict):
        json_data = json.dumps(json_data)
    ts = datetime.utcnow().isoformat()
    
    with get_db_conn() as conn:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(
            "SELECT name, role FROM Users WHERE username = %s AND is_active FOR SHARE",
            (doctor_id,),
        )
        actor = cur.fetchone()
        if not actor or actor["role"] != session["user"].get("role"):
            return jsonify({"success": False, "message": "Account changed. Sign in again."}), 403
        doctor_name = (actor["name"] or "").strip() or doctor_id
        cur.execute(
            "INSERT INTO Health_Records "
            "(student_id, event_id, doctor_id, doctor_name, category, json_data, timestamp) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (student_id, event_id, doctor_id, doctor_name, category, json_data, ts),
        )
        conn.commit()
        
    _notify_exam(student_id, event_id, category, doctor_id)
    log_audit(doctor_id, f"INSERT_{category.upper()}",
              f"Added record for student {student_id}")
    return jsonify({"success": True})


@bp.route("/api/health-records/exam", methods=["POST"])
@login_required
def api_save_full_exam():
    """Save a specialist examination (upsert by student + event + category).
    Enforces role-based ownership: the doctor's role must match specialist_category.
    """
    data = request.get_json(force=True)
    student_id = data.get("student_id")
    event_id = data.get("event_id", data.get("camp_id", 1))
    doctor_id = session["user"]["username"]
    if data.get("doctor_id") and data["doctor_id"] != doctor_id:
        return jsonify({"success": False, "message": "Sign in as the original doctor to sync"}), 403
    specialist_category = data.get("specialist_category", "FullExam")
    exam_data = data.get("exam_data", {})
    ts = datetime.utcnow().isoformat()
    json_str = json.dumps(exam_data) if isinstance(exam_data, dict) else str(exam_data)

    with get_db_conn() as conn:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        
        cur.execute(
            "SELECT role, name, COALESCE(is_active, TRUE) AS is_active FROM Users WHERE username = %s FOR SHARE",
            (doctor_id,),
        )
        user_row = cur.fetchone()
        if not user_row or not user_row["is_active"]:
            return jsonify({"success": False, "message": "Account is inactive"}), 403

        doctor_name = (user_row.get("name") or "").strip() or session["user"].get("name") or doctor_id
        
        if specialist_category != "FullExam":
            user_role = user_row["role"]
            if user_role != specialist_category and user_role != "Admin":
                return jsonify({
                    "success": False,
                    "message": f"Access denied: your role ({user_role}) cannot "
                               f"save {specialist_category} records."
                }), 403

        # Serialize simultaneous autosave and submit for the same student.
        cur.execute(
            "SELECT student_id FROM Students WHERE student_id = %s AND event_id = %s FOR UPDATE",
            (student_id, event_id),
        )
        if not cur.fetchone():
            return jsonify({"success": False, "message": "Student not found in this camp"}), 404

        try:
            cur.execute(
                "SELECT record_id FROM Health_Records "
                "WHERE student_id = %s AND event_id = %s AND category = %s",
                (student_id, event_id, specialist_category),
            )
            existing = cur.fetchone()

            if existing:
                cur.execute(
                    "UPDATE Health_Records "
                    "SET json_data = %s, timestamp = %s, doctor_id = %s, doctor_name = %s "
                    "WHERE record_id = %s",
                    (json_str, ts, doctor_id, doctor_name, existing["record_id"]),
                )
                record_id = existing["record_id"]
            else:
                cur.execute(
                    "INSERT INTO Health_Records "
                    "(student_id, event_id, doctor_id, doctor_name, category, json_data, timestamp) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING record_id",
                    (student_id, event_id, doctor_id, doctor_name, specialist_category, json_str, ts),
                )
                record_id = cur.fetchone()["record_id"]

            conn.commit()
        except Exception:
            conn.rollback()
            logger.exception("Exam save failed for student=%s, event=%s", student_id, event_id)
            return jsonify({"success": False, "message": "Save failed, please retry"}), 500

    log_audit(doctor_id, "SAVE_EXAM",
              f"Saved {specialist_category} exam for student {student_id}")

    _notify_exam(student_id, event_id, specialist_category, doctor_id)

    return jsonify({"success": True, "record_id": record_id})


@bp.route("/api/health-records/<int:student_id>")
def api_get_health_records(student_id):
    with get_db_conn() as conn:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(
            "SELECT hr.category, hr.json_data, hr.timestamp, hr.doctor_id, "
            "COALESCE(NULLIF(hr.doctor_name, ''), u.name, hr.doctor_id) AS doctor_name "
            "FROM Health_Records hr "
            "LEFT JOIN Users u ON u.username = hr.doctor_id "
            "WHERE hr.student_id = %s ORDER BY hr.timestamp DESC",
            (student_id,),
        )
        rows = cur.fetchall()
    return jsonify(rows_to_list(rows))
