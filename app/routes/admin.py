import logging
from datetime import datetime
from flask import Blueprint, request, jsonify, session
import psycopg2
import psycopg2.extras

from app.config import Config
from app.db import get_db_conn
from app.helpers import rows_to_list, row_to_dict, user_public, compute_event_status
from app.services.audit import log_audit

logger = logging.getLogger('aiims.admin')
bp = Blueprint('admin', __name__)

def _preserve_attribution(cur, username, target):
    # Fill missing historical names before changing the account.
    snapshot_name = (target.get("name") or "").strip() or username
    cur.execute(
        "UPDATE Health_Records "
        "SET doctor_name = %s WHERE doctor_id = %s "
        "AND NULLIF(BTRIM(doctor_name), '') IS NULL",
        (snapshot_name, username),
    )


@bp.route("/api/admin/users", methods=["GET"])
def api_admin_list_users():
    sess_user = session.get("user")
    if not sess_user or sess_user.get("role") != "Admin":
        return jsonify({"error": "Unauthorized"}), 403

    include_inactive = request.args.get("include_inactive", "").strip() == "1"
    where_clause = "" if include_inactive else "WHERE COALESCE(is_active, TRUE) = TRUE"

    with get_db_conn() as conn:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(
            f"SELECT username, email, name, role, designation, specialization, "
            f"COALESCE(is_active, TRUE) AS is_active "
            f"FROM Users {where_clause} ORDER BY username"
        )
        rows = cur.fetchall()
        
    return jsonify(rows_to_list(rows))

@bp.route("/api/admin/users/<username>", methods=["DELETE"])
def api_admin_delete_user(username):
    sess_user = session.get("user")
    if not sess_user or sess_user.get("role") != "Admin":
        return jsonify({"error": "Unauthorized"}), 403

    if sess_user['username'] == username:
        return jsonify({"success": False, "message": "Cannot delete yourself"}), 400

    try:
        with get_db_conn() as conn:
            cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            cur.execute(
                "SELECT username, name, role, COALESCE(is_active, TRUE) AS is_active "
                "FROM Users WHERE username = %s FOR UPDATE",
                (username,),
            )
            target = cur.fetchone()
            if not target or not target["is_active"]:
                return jsonify({"success": False, "message": "User not found"}), 404

            _preserve_attribution(cur, username, target)

            # Deactivate future/ongoing camp volunteer entries while preserving completed camp staff history
            cur.execute("""
                SELECT ev.event_id, e.start_date, e.end_date, e.tag
                FROM Event_Volunteers ev
                JOIN Events e ON e.event_id = ev.event_id
                WHERE ev.username = %s AND ev.active = 1
            """, (username,))
            for ev_row in cur.fetchall():
                status = (
                    'Cancelled'
                    if ev_row.get('tag') == 'Cancelled'
                    else compute_event_status(ev_row.get('start_date', ''), ev_row.get('end_date', ''))
                )
                if status in ('Upcoming', 'Ongoing'):
                    cur.execute(
                        "UPDATE Event_Volunteers SET active = 0 "
                        "WHERE event_id = %s AND username = %s",
                        (ev_row['event_id'], username),
                    )

            now = datetime.utcnow().isoformat()
            cur.execute(
                "UPDATE Users "
                "SET is_active = FALSE, deleted_at = %s, otp_code = NULL, otp_expires = NULL "
                "WHERE username = %s",
                (now, username),
            )
            conn.commit()
            
            log_audit(sess_user['username'], "DELETE_USER", f"Deactivated user {username} (preserved clinical records)")
            
        return jsonify({"success": True})
    except Exception:
        logger.exception(f"Failed to deactivate user {username}")
        return jsonify({"success": False, "message": "Failed to remove user due to DB error"}), 500


@bp.route("/api/admin/users/<username>/role", methods=["PUT"])
def api_admin_update_user_role(username):
    """Reassign a user's role without erasing or breaking existing records."""
    sess_user = session.get("user")
    if not sess_user or sess_user.get("role") != "Admin":
        return jsonify({"error": "Unauthorized"}), 403

    if sess_user["username"] == username:
        return jsonify({"success": False, "message": "Cannot change your own role"}), 400

    data = request.get_json(force=True) or {}
    new_role = (data.get("role") or "").strip()
    if new_role not in Config.ALL_ROLES:
        return jsonify({
            "success": False,
            "message": f"Role must be one of: {', '.join(Config.ALL_ROLES)}",
        }), 400

    try:
        with get_db_conn() as conn:
            cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            cur.execute(
                "SELECT username, email, role, name, designation, specialization, "
                "COALESCE(is_active, TRUE) AS is_active "
                "FROM Users WHERE username = %s FOR UPDATE",
                (username,),
            )
            target = cur.fetchone()
            if not target or not target["is_active"]:
                return jsonify({"success": False, "message": "User not found"}), 404

            old_role = target["role"]
            if old_role == new_role:
                return jsonify({"success": True, "user": user_public(row_to_dict(target))})

            # If assigning School POC and user has no linked school yet, create one
            if new_role == "School POC":
                cur.execute("SELECT school_id FROM Schools WHERE poc_username = %s", (username,))
                if not cur.fetchone():
                    school_name = (data.get("school_name") or "").strip()
                    if not school_name:
                        return jsonify({
                            "success": False,
                            "message": "School name is required when assigning School POC role",
                        }), 400
                    now = datetime.utcnow().isoformat()
                    cur.execute(
                        """INSERT INTO Schools (school_name, school_address, poc_username,
                           poc_name, poc_designation, poc_phone, poc_email, created_at)
                           VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
                        (
                            school_name,
                            (data.get("school_address") or "").strip(),
                            username,
                            target.get("name") or username,
                            (data.get("poc_designation") or target.get("designation") or "").strip(),
                            (data.get("poc_phone") or "").strip(),
                            target.get("email") or "",
                            now,
                        ),
                    )

            _preserve_attribution(cur, username, target)

            # Update User role & specialization (Health_Records.category & doctor_id stay intact)
            cur.execute(
                "UPDATE Users SET role = %s, specialization = %s WHERE username = %s",
                (new_role, new_role, username),
            )

            # Sync active volunteer entries only for Upcoming/Ongoing camps; keep Completed camp history intact
            cur.execute("""
                SELECT ev.event_id, e.start_date, e.end_date, e.tag
                FROM Event_Volunteers ev
                JOIN Events e ON e.event_id = ev.event_id
                WHERE ev.username = %s AND ev.active = 1
            """, (username,))
            for ev_row in cur.fetchall():
                status = (
                    'Cancelled'
                    if ev_row.get('tag') == 'Cancelled'
                    else compute_event_status(ev_row.get('start_date', ''), ev_row.get('end_date', ''))
                )
                if status in ('Upcoming', 'Ongoing'):
                    if new_role in Config.SPECIALIST_ROLES:
                        cur.execute(
                            "UPDATE Event_Volunteers SET category = %s "
                            "WHERE event_id = %s AND username = %s",
                            (new_role, ev_row['event_id'], username),
                        )
                    else:
                        cur.execute(
                            "UPDATE Event_Volunteers SET active = 0 "
                            "WHERE event_id = %s AND username = %s",
                            (ev_row['event_id'], username),
                        )

            conn.commit()
            cur.execute(
                "SELECT username, email, role, name, designation, specialization "
                "FROM Users WHERE username = %s",
                (username,),
            )
            updated = row_to_dict(cur.fetchone())

        log_audit(
            sess_user["username"],
            "CHANGE_USER_ROLE",
            f"Changed role for {username} from {old_role} to {new_role}",
        )
        return jsonify({"success": True, "user": user_public(updated)})
    except Exception:
        logger.exception(f"Failed to update role for {username}")
        return jsonify({"success": False, "message": "Failed to update user role"}), 500

@bp.route("/api/admin/logs", methods=["GET"])
def api_admin_logs():
    """Return audit log entries — Admin only."""
    sess_user = session.get("user")
    if not sess_user or sess_user.get("role") != "Admin":
        return jsonify({"error": "Unauthorized"}), 403

    limit = min(int(request.args.get("limit", 200)), 500)
    action_filter = request.args.get("action", "").strip()
    user_filter = request.args.get("user_id", "").strip()

    conditions = []
    params = []

    if action_filter:
        conditions.append("action = %s")
        params.append(action_filter)
    if user_filter:
        conditions.append("user_id ILIKE %s")
        params.append(f"%{user_filter}%")

    where_clause = ("WHERE " + " AND ".join(conditions)) if conditions else ""
    params.append(limit)

    with get_db_conn() as conn:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(
            f"SELECT log_id, timestamp, user_id, action, details "
            f"FROM Audit_Logs {where_clause} ORDER BY timestamp DESC LIMIT %s",
            params,
        )
        rows = cur.fetchall()
        
    return jsonify(rows_to_list(rows))
