"""preserve_user_attribution

Revision ID: c4d5e6f7a8b9
Revises: b3c4d5e6f7g8
Create Date: 2026-12-23 10:20:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'c4d5e6f7a8b9'
down_revision: Union[str, Sequence[str], None] = 'b3c4d5e6f7g8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Support user archiving (soft-delete) and snapshot doctor_name on Health_Records."""
    op.execute("""
        ALTER TABLE Users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE Users ADD COLUMN IF NOT EXISTS deleted_at TEXT DEFAULT '';

        DROP INDEX IF EXISTS idx_users_email;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email
            ON Users(email) WHERE email IS NOT NULL AND is_active = TRUE;

        ALTER TABLE Health_Records ADD COLUMN IF NOT EXISTS doctor_name TEXT DEFAULT '';
        UPDATE Health_Records hr
        SET doctor_name = COALESCE(NULLIF(u.name, ''), hr.doctor_id)
        FROM Users u
        WHERE hr.doctor_id = u.username
          AND (hr.doctor_name IS NULL OR hr.doctor_name = '');
    """)


def downgrade() -> None:
    """Revert user archiving and doctor_name snapshot."""
    op.execute("""
        DROP INDEX IF EXISTS idx_users_email;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email
            ON Users(email) WHERE email IS NOT NULL;

        ALTER TABLE Health_Records DROP COLUMN IF EXISTS doctor_name;
        ALTER TABLE Users DROP COLUMN IF EXISTS deleted_at;
        ALTER TABLE Users DROP COLUMN IF EXISTS is_active;
    """)
