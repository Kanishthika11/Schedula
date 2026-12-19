"""
Database Router for Audit Logs

Routes AuditLog model to the 'audit_db' database so that
audit logs survive backup/restore operations on the main database.

Story: 6.2 - Automated Backups (Persistent Audit Trail)
"""


def _is_shared_audit_db():
    """Return True when default and audit_db point to the exact same database."""
    from django.conf import settings
    d = settings.DATABASES.get('default', {})
    a = settings.DATABASES.get('audit_db', {})
    return (
        d.get('ENGINE') == a.get('ENGINE')
        and d.get('NAME') == a.get('NAME')
        and d.get('HOST') == a.get('HOST')
        and d.get('PORT') == a.get('PORT')
    )


class AuditLogRouter:
    """
    Routes AuditLog reads/writes to the 'audit_db' database.
    All other models use the 'default' database.
    When default and audit_db share a single database (e.g., Render free tier),
    allows AuditLog to migrate alongside core tables on 'default'.
    """

    audit_models = {'auditlog'}

    def db_for_read(self, model, **hints):
        if model._meta.model_name in self.audit_models:
            return 'default' if _is_shared_audit_db() else 'audit_db'
        return None

    def db_for_write(self, model, **hints):
        if model._meta.model_name in self.audit_models:
            return 'default' if _is_shared_audit_db() else 'audit_db'
        return None

    def allow_relation(self, obj1, obj2, **hints):
        return True

    def allow_migrate(self, db, app_label, model_name=None, **hints):
        if _is_shared_audit_db():
            return db == 'default'
        if model_name in self.audit_models:
            return db == 'audit_db'
        if db == 'audit_db':
            return False
        return None
